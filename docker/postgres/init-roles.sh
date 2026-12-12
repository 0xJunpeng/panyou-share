#!/bin/sh
# 首次初始化数据库时以超级用户（POSTGRES_USER，默认 panyou_yang_admin）执行。
# 创建扩展 + 两个最小权限角色；严禁出现 postgres/admin/root/sa 等独立默认账号名。
# 超级用户由 compose 显式提供固定自定义名；另两个角色名一律带随机后缀，不提供可猜测的默认值。
# 注意：psql 变量不会在 $$ ... $$ 内替换，因此这里不用 DO 块。
set -eu

: "${POSTGRES_USER:?POSTGRES_USER 必填}"
: "${POSTGRES_DB:?POSTGRES_DB 必填}"
: "${PG_MIGRATOR_USER:?PG_MIGRATOR_USER 必填（请使用带随机后缀的不可猜测名称）}"
: "${PG_APP_USER:?PG_APP_USER 必填（请使用带随机后缀的不可猜测名称）}"
: "${PG_MIGRATOR_PASSWORD:?PG_MIGRATOR_PASSWORD 必填}"
: "${PG_APP_PASSWORD:?PG_APP_PASSWORD 必填}"

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<-EOSQL
  CREATE EXTENSION IF NOT EXISTS pg_trgm;
  CREATE EXTENSION IF NOT EXISTS pgcrypto;
EOSQL

psql -v ON_ERROR_STOP=1 \
     -v migrator_user="$PG_MIGRATOR_USER" \
     -v app_user="$PG_APP_USER" \
     -v migrator_pw="$PG_MIGRATOR_PASSWORD" \
     -v app_pw="$PG_APP_PASSWORD" \
     -v dbname="$POSTGRES_DB" \
     --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<-EOSQL
  CREATE ROLE :"migrator_user" LOGIN PASSWORD :'migrator_pw' CREATEDB;
  CREATE ROLE :"app_user" LOGIN PASSWORD :'app_pw' NOSUPERUSER NOCREATEDB NOREPLICATION;

  GRANT CONNECT ON DATABASE :"dbname" TO :"migrator_user", :"app_user";
  GRANT USAGE, CREATE ON SCHEMA public TO :"migrator_user";
  GRANT USAGE ON SCHEMA public TO :"app_user";
  ALTER DEFAULT PRIVILEGES FOR ROLE :"migrator_user" IN SCHEMA public
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO :"app_user";
EOSQL

echo "[init-roles] $PG_MIGRATOR_USER / $PG_APP_USER 已创建并授权"
