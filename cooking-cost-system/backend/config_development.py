import os
from config import Config, require_env


class DevelopmentConfig(Config):
    DEBUG = True
    ENV = 'development'
    SECRET_KEY = require_env('SECRET_KEY')
    JWT_SECRET = os.environ.get('JWT_SECRET', SECRET_KEY)
    SQLALCHEMY_DATABASE_URI = require_env('DATABASE_URL')
