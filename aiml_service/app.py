"""FastAPI transport layer for the PS16 AI/ML recommendation service."""
from fastapi import FastAPI, HTTPException

from engine import evaluate_request
from schemas import RecommendationRequest, RecommendationResponse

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
    try:
        early_result = evaluate_request(request)
    except (OSError, ValueError) as exc:
        raise HTTPException(status_code=500, detail="Exercise catalog could not be loaded.") from exc

    return RecommendationResponse.model_validate(early_result)
