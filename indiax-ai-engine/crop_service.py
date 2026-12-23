"""Only publish the model-backed crop endpoint in the live deployment."""
from fastapi import FastAPI, HTTPException
from main import models, encoders, predict_pesticide_risk

app = FastAPI(title="IndiaX experimental crop estimates")
app.post("/predict-pesticide-risk")(predict_pesticide_risk)


@app.get("/health")
def health():
    if "crop" not in encoders or not {"pesticide_cls", "pesticide_reg"} <= models.keys():
        raise HTTPException(503, "Model artifacts unavailable")
    return {"status": "ok", "trainingData": "synthetic"}
