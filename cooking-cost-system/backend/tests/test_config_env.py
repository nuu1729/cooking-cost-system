"""各環境の設定が、その環境で使う環境変数だけを要求することを確認する。

設定クラスは import 時に評価されるため、毎回新しい Python プロセスで読み込む。
"""
import os
import subprocess
import sys
from pathlib import Path

import pytest

BACKEND_DIR = Path(__file__).resolve().parent.parent

PRODUCTION_ENV = {
    'SECRET_KEY': 'secret',
    'JWT_SECRET': 'jwt',
    'CF_ACCOUNT_ID': 'account',
    'CF_D1_DATABASE_ID': 'database',
    'CF_D1_API_TOKEN': 'token',
    'CORS_ORIGIN': 'https://example.com',
    'RESEND_API_KEY': 'resend',
    'RESEND_FROM_EMAIL': 'noreply@example.com',
    'FRONTEND_URL': 'https://example.com',
}


def _load(code, secrets_dir, **env):
    # 空文字は「未設定」扱い。変数を消すだけだと load_dotenv() がローカルの .env から補ってしまう
    blank = dict.fromkeys(
        ['SECRET_KEY', 'JWT_SECRET', 'DATABASE_URL', 'DATABASE_URL_STAGING'], '')
    return subprocess.run(
        [sys.executable, '-c', code],
        cwd=BACKEND_DIR,
        env={**os.environ, **blank, 'SECRETS_DIR': str(secrets_dir), **env},
        capture_output=True, text=True,
    )


PRINT_PRODUCTION = (
    'from config_production import ProductionConfig as C;'
    'print(C.SECRET_KEY, C.SQLALCHEMY_DATABASE_URI)'
)


def test_production_does_not_require_database_url(tmp_path):
    result = _load(PRINT_PRODUCTION, tmp_path, **PRODUCTION_ENV)
    assert result.returncode == 0, result.stderr
    assert result.stdout.strip() == 'secret cloudflare_d1://account:token@database'


def test_production_reads_secret_key_from_file_only(tmp_path):
    (tmp_path / 'secret_key').write_text('from-file')
    result = _load(PRINT_PRODUCTION, tmp_path, **{**PRODUCTION_ENV, 'SECRET_KEY': ''})
    assert result.returncode == 0, result.stderr
    assert result.stdout.startswith('from-file ')


def test_production_strips_surrounding_whitespace(tmp_path):
    names = list(PRODUCTION_ENV)
    result = _load(
        f'from config_production import ProductionConfig as C;print([getattr(C, n) for n in {names}])',
        tmp_path, **{name: f'\t{value} \n' for name, value in PRODUCTION_ENV.items()})
    assert result.returncode == 0, result.stderr
    assert result.stdout.strip() == str(list(PRODUCTION_ENV.values()))


def test_staging_does_not_require_database_url(tmp_path):
    result = _load('import config_staging', tmp_path,
                   SECRET_KEY='secret', DATABASE_URL_STAGING='sqlite:///:memory:')
    assert result.returncode == 0, result.stderr


@pytest.mark.parametrize('module, env, missing', [
    ('config_development', {'SECRET_KEY': 'secret'}, 'DATABASE_URL'),
    ('config_development', {'DATABASE_URL': 'sqlite:///:memory:'}, 'SECRET_KEY'),
    ('config_staging', {'SECRET_KEY': 'secret'}, 'DATABASE_URL_STAGING'),
    ('config_production', {**PRODUCTION_ENV, 'SECRET_KEY': ''}, 'SECRET_KEY'),
    ('config_production', {**PRODUCTION_ENV, 'CF_D1_API_TOKEN': ' \n'}, 'CF_D1_API_TOKEN'),
])
def test_missing_required_variable_fails(tmp_path, module, env, missing):
    result = _load(f'import {module}', tmp_path, **env)
    assert result.returncode != 0
    assert 'RuntimeError' in result.stderr
    assert missing in result.stderr
