from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
import httpx
import logging

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("gateway")

app = FastAPI(title="API Gateway", description="Unified access to microservices")

# CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Service mapping by URL prefixes
PREFIX_TO_SERVICE = {
    "/api/v3/": 8007,           # Books v3
    "/api/v1/social": 8004,     # Social
    "/api/v1/rag": 8005,        # RAG
    "/api/v1/recommend": 8006,  # Recommendation
    "/api/v1/profile": 8006,    # Recommendation Profile
    "/api/v1/follow": 8003,     # Follow
    "/api/v1/users": 8002,      # User
    "/api/v1/me": 8002,         # User
    # Auth endpoints
    "/api/v1/register": 8001,
    "/api/v1/login": 8001,
    "/api/v1/logout": 8001,
    "/api/v1/refresh": 8001,
    "/api/v1/verify": 8001,
}

@app.get("/")
async def root():
    return {"message": "API Gateway Running", "routes": list(PREFIX_TO_SERVICE.keys())}

@app.api_route("/{path:path}", methods=["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"])
async def proxy(path: str, request: Request):
    full_path = f"/{path}"
    
    # Check for direct service matching like the old way if needed
    # But primarily route by prefix
    target_port = None
    
    for prefix, port in PREFIX_TO_SERVICE.items():
        if full_path.startswith(prefix):
            target_port = port
            break
            
    if not target_port:
        return Response(status_code=404, content=f"No routing rule found for path {full_path}")
        
    url = f"http://127.0.0.1:{target_port}{full_path}"
    
    body = await request.body()
    headers = dict(request.headers)
    headers.pop("host", None)
    
    async with httpx.AsyncClient(timeout=30.0) as client:
        try:
            response = await client.request(
                method=request.method,
                url=url,
                headers=headers,
                content=body,
                params=request.query_params,
            )
            # Remove specific hop-by-hop headers to prevent proxy issues
            response_headers = dict(response.headers)
            response_headers.pop("content-encoding", None)
            response_headers.pop("content-length", None)
            
            return Response(
                status_code=response.status_code,
                content=response.content,
                headers=response_headers,
            )
        except httpx.RequestError as exc:
            logger.error(f"Gateway Error: {exc} connecting to {url}")
            return Response(status_code=503, content=f"Service unavailable")

if __name__ == "__main__":
    import uvicorn
    # Commonly run gateway on 8000
    uvicorn.run(app, host="0.0.0.0", port=8000)
