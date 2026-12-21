"""Boundary to Samson's external ML implementation plus modular rule-based fallback.

No PII and no database session are ever passed into the external ML module or API.
"""

from __future__ import annotations

import logging
from importlib import import_module

import httpx
from fastapi import HTTPException
from pydantic import TypeAdapter

from app.core.config import settings
from app.schemas import Abstention, Constraints, Recommendation
from app.services.workout_generator import EligiblePool, RuleBasedGenerator

logger = logging.getLogger(__name__)
response_schema = TypeAdapter(Recommendation | Abstention)


def recommend(request: Constraints) -> Recommendation | Abstention:
    """Invoke the configured external ML provider (strictly 7-field Constraints contract)."""
    payload = request.model_dump(mode="json")
    if not request.restriction_data_confirmed:
        raise HTTPException(
            409,
            "Please review and confirm injury restrictions before generating a workout draft.",
        )
    if settings.ml_mode == "disabled":
        raise HTTPException(
            503,
            "Automated workout recommendations are currently disabled. Create a manual draft or enable the rule-based generator.",
        )
    try:
        if settings.ml_mode == "api":
            if not settings.ml_service_url:
                raise ValueError("ML_SERVICE_URL is not configured")
            response = httpx.post(settings.ml_service_url, json=payload, timeout=10)
            response.raise_for_status()
            result = response.json()
        elif settings.ml_mode == "module":
            module, method = settings.ml_module.split(":")
            result = getattr(import_module(module), method)(payload)
        else:
            raise ValueError(f"Unsupported external ML mode: {settings.ml_mode}")
        return response_schema.validate_python(result)
    except HTTPException:
        raise
    except Exception:
        logger.exception(
            "External ML recommendation failed (mode=%s, trainee_id=%s)",
            settings.ml_mode,
            request.trainee_id,
        )
        raise HTTPException(
            503,
            "The recommendation service is temporarily unavailable. Please retry or create a manual draft.",
        ) from None


def generate_plan(
    request: Constraints,
    pool: EligiblePool,
    *,
    gender: str | None = None,
) -> tuple[Recommendation | Abstention, str]:
    """Run ML recommendation or the temporary rule-based engine behind one interface.

    Returns (recommendation_or_abstention, source_label).
    """
    if not request.restriction_data_confirmed:
        raise HTTPException(
            409,
            "Please review and confirm injury restrictions before generating a workout draft.",
        )

    # Rule-based modes (mock keeps "MOCK" in source label for development test compatibility).
    if settings.ml_mode in {"mock", "rule_based"}:
        if settings.ml_mode == "mock" and settings.production:
            raise HTTPException(
                503,
                "Development mock mode is disabled in production.",
            )
        source = (
            "RULE-BASED (DEV MOCK)"
            if settings.ml_mode == "mock"
            else "RULE-BASED"
        )
        # If selected gym equipment is completely out of service, return 409 clearly.
        if not pool.eligible and pool.unavailable_selected:
            gear_list = ", ".join(
                g.replace("_", " ") for g in pool.unavailable_selected
            )
            logger.warning(
                "Generation blocked: selected equipment out of service trainee=%s equipment=%s",
                request.trainee_id,
                pool.unavailable_selected,
            )
            raise HTTPException(
                409,
                f"Selected equipment ({gear_list}) is currently out of service in the gym. Update the equipment selection or contact an admin.",
            )
        engine = RuleBasedGenerator(source=source)
        return engine.generate(request, pool, gender=gender), source

    if settings.ml_mode == "disabled":
        raise HTTPException(
            503,
            "Automated workout recommendations are currently disabled. Create a manual draft or enable the rule-based generator.",
        )

    try:
        return recommend(request), "ML"
    except HTTPException as exc:
        if exc.status_code == 503 and settings.ml_fallback_to_rules:
            logger.warning(
                "ML unavailable for trainee=%s; falling back to RuleBasedGenerator",
                request.trainee_id,
            )
            fallback_source = "RULE-BASED (ML Fallback)"
            engine = RuleBasedGenerator(
                source=fallback_source,
                extra_flags=[
                    "ML service unavailable — generated using rule-based fallback"
                ],
            )
            return engine.generate(request, pool, gender=gender), fallback_source
        raise
