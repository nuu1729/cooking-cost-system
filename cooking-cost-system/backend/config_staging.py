import os
from config import Config, DEFAULT_CORS_ORIGIN, require_env, validate_cors_origins


class StagingConfig(Config):
    DEBUG = True
    ENV = 'staging'
    SECRET_KEY = require_env('SECRET_KEY')
    JWT_SECRET = os.environ.get('JWT_SECRET', SECRET_KEY)
    SQLALCHEMY_DATABASE_URI = require_env('DATABASE_URL_STAGING')
    CORS_ORIGIN = validate_cors_origins(
        os.environ.get('CORS_ORIGIN', DEFAULT_CORS_ORIGIN),
        require_https=False,
        allow_local=True,
    )
