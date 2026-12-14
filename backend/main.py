

from contextlib import asynccontextmanager
from typing import Literal

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    model_validator
)

from inference import PacMindInference


# ==========================================
# DIRECTION AND DEVICE TYPES
# ==========================================

Direction = Literal[
    "UP",
    "DOWN",
    "LEFT",
    "RIGHT"
]

Device = Literal[
    "CPU",
    "GPU",
    "NPU"
]


# ==========================================
# REQUEST SCHEMAS
# ==========================================

class DirectionFeatures(BaseModel):

    model_config = ConfigDict(
        extra="ignore",
        allow_inf_nan=False
    )

    pelletDist: float = Field(ge=0)

    ghostDist: float = Field(ge=0)

    powerPelletDist: float = Field(ge=0)

    ghostClosing: bool

    deadEnd: bool


class PredictionState(BaseModel):

    model_config = ConfigDict(
        extra="ignore"
    )

    junctionId: int | str

    legalDirections: list[Direction] = Field(
        min_length=1,
        max_length=4
    )

    currentDirection: Direction | None = None

    recentDirections: list[Direction] = Field(
        default_factory=list,
        max_length=3
    )

    perDirection: dict[
        Direction,
        DirectionFeatures
    ]

    @model_validator(mode="after")
    def validate_directions(self):

        legal = set(self.legalDirections)

        if len(legal) != len(
            self.legalDirections
        ):

            raise ValueError(
                "Duplicate legal directions"
            )

        missing = legal - set(
            self.perDirection.keys()
        )

        if missing:

            raise ValueError(
                "Missing perDirection features "
                f"for: {sorted(missing)}"
            )

        return self


# ==========================================
# RESPONSE SCHEMAS
# ==========================================

class PredictionResponse(BaseModel):

    prediction: Direction

    latency_ms: float = Field(
        ge=0,
        allow_inf_nan=False
    )

    device: Device

    confidence: float = Field(
        ge=0,
        le=1,
        allow_inf_nan=False
    )

    source: Literal["openvino"]


class HealthResponse(BaseModel):

    status: Literal["ok"]

    device: Device


# ==========================================
# APPLICATION LIFESPAN
# ==========================================

@asynccontextmanager
async def lifespan(app: FastAPI):

    # Compile OpenVINO once during startup
    app.state.engine = PacMindInference()

    yield

    app.state.engine = None


# ==========================================
# FASTAPI APPLICATION
# ==========================================

app = FastAPI(

    title="PAC-MIND AI Backend",

    description=(
        "Intel OpenVINO powered "
        "player movement prediction"
    ),

    version="1.0.0",

    lifespan=lifespan
)


# ==========================================
# CORS CONFIGURATION
# ==========================================

app.add_middleware(

    CORSMiddleware,

    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173"
    ],

    allow_credentials=False,

    allow_methods=[
        "GET",
        "POST",
        "OPTIONS"
    ],

    allow_headers=[
        "Content-Type"
    ]
)


# ==========================================
# ROOT ENDPOINT
# ==========================================

@app.get("/")
def root():

    return {
        "message": "PAC-MIND AI Backend is running",
        "engine": "Intel OpenVINO",
        "contract_version": "1.0"
    }


# ==========================================
# HEALTH ENDPOINT
# ==========================================

@app.get(
    "/health",
    response_model=HealthResponse
)
def health():

    return {
        "status": "ok",
        "device": app.state.engine.device
    }


# ==========================================
# PREDICTION ENDPOINT
# ==========================================

@app.post(
    "/predict",
    response_model=PredictionResponse
)
def predict(state: PredictionState):

    # The frozen model needs current direction.
    # Never invent missing movement features.
    if state.currentDirection is None:

        raise HTTPException(

            status_code=422,

            detail=(
                "currentDirection is required "
                "for the trained movement model"
            )
        )

    try:

        result = app.state.engine.predict(

            current_direction=(
                state.currentDirection
            ),

            recent_directions=(
                state.recentDirections
            ),

            legal_directions=(
                state.legalDirections
            )
        )

        # Final legality verification
        if result["prediction"] not in (
            state.legalDirections
        ):

            raise RuntimeError(
                "Illegal model prediction"
            )

        return result

    except ValueError as exc:

        raise HTTPException(
            status_code=422,
            detail=str(exc)
        ) from exc

    except Exception as exc:

        print(
            "OpenVINO inference error:",
            str(exc)
        )

        # Non-2xx response activates
        # frontend JavaScript fallback.
        raise HTTPException(

            status_code=503,

            detail=(
                "OpenVINO inference unavailable"
            )

        ) from exc
