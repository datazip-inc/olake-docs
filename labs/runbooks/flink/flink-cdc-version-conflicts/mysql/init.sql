CREATE DATABASE inventory;
USE inventory;

CREATE TABLE customers (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  first_name VARCHAR(255) NOT NULL,
  last_name VARCHAR(255) NOT NULL,
  email VARCHAR(255) NOT NULL UNIQUE
);

INSERT INTO customers (first_name, last_name, email) VALUES
  ('Sally', 'Thomas', 'sally.thomas@example.com'),
  ('George', 'Bailey', 'gbailey@example.com'),
  ('Edward', 'Walker', 'ed@example.com'),
  ('Anne', 'Kretchmar', 'annek@example.com');

-- The capture user, with the grants the Flink CDC MySQL connector page lists. It uses
-- mysql_native_password so that the oldest connector versions in the lab can log in: the lab is about
-- the versions of Flink and Flink CDC, so the authentication method stays the same for every case.
-- RELOAD and LOCK TABLES are for the two cases that set scan.incremental.snapshot.enabled = false.
-- That older snapshot locks the tables, and without them it stopped with "User does not have the
-- 'LOCK TABLES' privilege required to obtain a consistent snapshot".
CREATE USER 'flinkcdc'@'%' IDENTIFIED WITH mysql_native_password BY 'labpw';
GRANT SELECT, SHOW DATABASES, REPLICATION SLAVE, REPLICATION CLIENT, RELOAD, LOCK TABLES ON *.* TO 'flinkcdc'@'%';
FLUSH PRIVILEGES;
