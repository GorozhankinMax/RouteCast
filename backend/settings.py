import os
import secrets
from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parents[1] / ".env")
SECRET_KEY = os.getenv("DJANGO_SECRET_KEY") or secrets.token_urlsafe(55)
DEBUG = False
ALLOWED_HOSTS = os.getenv("ALLOWED_HOSTS", "127.0.0.1,localhost").split(",")
CORS_ALLOWED_ORIGINS = os.getenv(
    "CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
).split(",")
MIDDLEWARE = [
    "corsheaders.middleware.CorsMiddleware",
    "django.middleware.security.SecurityMiddleware",
    "django.middleware.gzip.GZipMiddleware",
    "django.middleware.common.CommonMiddleware",
]
ROOT_URLCONF = "routing.views"
INSTALLED_APPS = ["rest_framework", "corsheaders"]
DATA_UPLOAD_MAX_MEMORY_SIZE = 250000
WSGI_APPLICATION = "wsgi.application"
if os.getenv("VERCEL"):
    ALLOWED_HOSTS.extend(
        filter(
            None, [os.getenv("VERCEL_URL"), os.getenv("VERCEL_PROJECT_PRODUCTION_URL")]
        )
    )
    if os.getenv("VERCEL_ENV") == "production" and not os.getenv("DJANGO_SECRET_KEY"):
        raise RuntimeError("Missing server signing configuration")
USE_TZ = True
TIME_ZONE = "UTC"
REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [],
    "UNAUTHENTICATED_USER": None,
    "DEFAULT_PARSER_CLASSES": ["rest_framework.parsers.JSONParser"],
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
    "DEFAULT_THROTTLE_CLASSES": ["rest_framework.throttling.ScopedRateThrottle"],
    "DEFAULT_THROTTLE_RATES": {
        "search": "45/min",
        "trip": "8/min",
        "grid": "10/min",
        "area_weather": "6/min",
    },
    "EXCEPTION_HANDLER": "routing.errors.handler",
}
CACHES = {
    "default": {
        "BACKEND": "django.core.cache.backends.locmem.LocMemCache",
        "OPTIONS": {"MAX_ENTRIES": 1200},
    }
}
LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "handlers": {"null": {"class": "logging.NullHandler"}},
    "loggers": {
        name: {"handlers": ["null"], "propagate": False}
        for name in ["django.server", "httpx", "httpcore"]
    },
}
