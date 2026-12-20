-- Runs once, when the postgres-data volume is first created.
-- A separate database for integration tests so they never touch development data.
CREATE DATABASE ajkerhisab_test;
