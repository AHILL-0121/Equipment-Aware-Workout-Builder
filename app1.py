"""FastAPI transport layer for the PS16 AI/ML recommendation service."""
import logging

from fastapi import FastAPI, HTTPException

from engine import evaluate_request
from schemas import RecommendationRequest, RecommendationResponse

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
logger = logging.getLogger("aiml_service")

app = FastAPI(
    title="PS16 AI&ML Workout Engine",
    version="1.0.0",
    description="Equipment-aware workout draft recommendations for FSD integration.",
)


@app.get("/health")
def health() -> dict[str, str]:
    """Simple liveness check for local development and FSD integration."""
    return {"status": "ok", "service": "aiml-workout-engine"}


@app.post("/recommend", response_model=RecommendationResponse)
def recommend(request: RecommendationRequest) -> RecommendationResponse:
    """Run the deterministic safety, ranking and draft-assembly pipeline."""
    catalog_source = "request_catalog" if request.catalog is not None else "seed_json"
    try:
        early_result = evaluate_request(request, catalog=request.catalog)
    except (OSError, ValueError) as exc:
        logger.exception("Exercise catalog load failed (catalog_source=%s)", catalog_source)
        raise HTTPException(status_code=500, detail="Exercise catalog could not be loaded.") from exc

    response = RecommendationResponse.model_validate(early_result)
    summary = response.filtered_summary.model_dump() if response.filtered_summary else None
    logger.info(
        "Recommendation evaluated (status=%s catalog_source=%s filtered_summary=%s)",
        response.status,
        catalog_source,
        summary,
    )
    return response
