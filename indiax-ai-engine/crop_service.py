"""Publish the model-backed crop and stewardship advisory endpoints."""
from fastapi import FastAPI, HTTPException
from main import (
    models,
    encoders,
    predict_pesticide_risk,
    predict_harvest_safety,
    detect_amr_misuse,
    analyze_cross_contamination,
)

app = FastAPI(title="IndiaX experimental risk and stewardship estimates")
app.post("/predict-pesticide-risk")(predict_pesticide_risk)
app.post("/harvest-safety")(predict_harvest_safety)
app.post("/antimicrobial-misuse")(detect_amr_misuse)
app.post("/cross-contamination")(analyze_cross_contamination)


@app.get("/health")
def health():
    if "crop" not in encoders or not {"pesticide_cls", "pesticide_reg"} <= models.keys():
        raise HTTPException(503, "Model artifacts unavailable")
    return {
        "status": "ok",
        "trainingData": "synthetic",
        "endpoints": [
            "/predict-pesticide-risk",
            "/harvest-safety",
            "/antimicrobial-misuse",
            "/cross-contamination",
        ],
    }
