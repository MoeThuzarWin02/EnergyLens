
import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from routers.ocr_router import router as ocr_router
from routers.pca_router import router as pca_router
from routers.topsis_router import router as topsis_router
from routers.epi_router import router as epi_router
from routers.simulation_router import router as simulation_router
from routers.historical_estimation_router import (
    router as historical_estimation_router
)
from routers.prediction_router import router as prediction_router


app = FastAPI(
    title="EnergyLens API",
    description="Backend API for EnergyLens Energy Management System",
    version="1.0.0"
)


# Local frontend origins
allowed_origins = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:8000",
    "http://127.0.0.1:8000",
]


# Additional frontend origins from Render environment variables
frontend_origins = os.getenv("FRONTEND_ORIGINS", "")

allowed_origins.extend(
    origin.strip().rstrip("/")
    for origin in frontend_origins.split(",")
    if origin.strip()
)


# Remove duplicate origins
allowed_origins = list(dict.fromkeys(allowed_origins))


# Configure CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# Register API routers
app.include_router(ocr_router)
app.include_router(pca_router)
app.include_router(topsis_router)
app.include_router(epi_router)
app.include_router(simulation_router)
app.include_router(historical_estimation_router)
app.include_router(prediction_router)


@app.get("/")
async def home():
    return {
        "message": "Welcome to EnergyLens API",
        "status": "running"
    }


@app.get("/health")
async def health_check():
    return {
        "status": "healthy",
        "application": "EnergyLens"
    }


@app.get("/api/info")
async def api_info():
    return {
        "project": "EnergyLens",
        "backend": "FastAPI",
        "version": "1.0.0",
        "modules": [
            "OCR",
            "Translation",
            "Analytics",
            "Predictions"
        ]
    }
