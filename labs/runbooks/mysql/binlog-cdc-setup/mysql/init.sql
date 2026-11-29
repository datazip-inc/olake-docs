-- The tables of the lab. Written without features newer than MySQL 5.7, so all three versions load it.
CREATE DATABASE inventory;
USE inventory;

-- Five customers. Row 5 is the example of the original post: age 25, changed to 30.
CREATE TABLE customers (
  id INT NOT NULL PRIMARY KEY,
  name VARCHAR(64) NOT NULL,
  address VARCHAR(128) NOT NULL,
  age INT NOT NULL,
  notes TEXT
);

INSERT INTO customers VALUES
  (1, 'John Doe', '123 Elm St', 25, 'first customer'),
  (2, 'Asha Rao', '9 Lake Rd', 41, 'prefers email'),
  (3, 'Li Wei', '77 Hill Ave', 33, 'gift wrap'),
  (4, 'Maria Silva', '5 Rua Nova', 29, NULL),
  (5, 'Omar Khan', '18 Park Ln', 25, 'vip');

-- 1,000 rows for statements that change many rows at once.
CREATE TABLE bulk (
  id INT NOT NULL PRIMARY KEY,
  n INT NOT NULL,
  pad CHAR(100) NOT NULL
);

INSERT INTO bulk (id, n, pad)
SELECT a.d + 10 * b.d + 100 * c.d + 1, 0, REPEAT('x', 100)
FROM (SELECT 0 d UNION ALL SELECT 1 UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4
      UNION ALL SELECT 5 UNION ALL SELECT 6 UNION ALL SELECT 7 UNION ALL SELECT 8 UNION ALL SELECT 9) a,
     (SELECT 0 d UNION ALL SELECT 1 UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4
      UNION ALL SELECT 5 UNION ALL SELECT 6 UNION ALL SELECT 7 UNION ALL SELECT 8 UNION ALL SELECT 9) b,
     (SELECT 0 d UNION ALL SELECT 1 UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4
      UNION ALL SELECT 5 UNION ALL SELECT 6 UNION ALL SELECT 7 UNION ALL SELECT 8 UNION ALL SELECT 9) c;

-- Large rows, for a transaction bigger than max_binlog_size.
CREATE TABLE filler (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  pad MEDIUMBLOB NOT NULL
);

-- The database of the point-in-time recovery step.
CREATE DATABASE shop;
CREATE TABLE shop.orders (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  item VARCHAR(32) NOT NULL,
  qty INT NOT NULL
);
INSERT INTO shop.orders (item, qty) VALUES ('pen', 1), ('ink', 2), ('pad', 3), ('clip', 4), ('tape', 5);

-- A second database that the filter step leaves out of the binary log.
CREATE DATABASE noise;
CREATE TABLE noise.ticks (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  note VARCHAR(32) NOT NULL DEFAULT ''
);

-- A replication user for the replica, a capture user with the grants the Debezium MySQL connector
-- documents, and an application user with only table privileges.
CREATE USER 'repl'@'%' IDENTIFIED BY 'replpw';
GRANT REPLICATION SLAVE ON *.* TO 'repl'@'%';
CREATE USER 'debezium'@'%' IDENTIFIED BY 'dbz';
GRANT SELECT, RELOAD, SHOW DATABASES, REPLICATION SLAVE, REPLICATION CLIENT ON *.* TO 'debezium'@'%';
CREATE USER 'app'@'%' IDENTIFIED BY 'apppw';
GRANT SELECT, INSERT, UPDATE, DELETE ON inventory.* TO 'app'@'%';
FLUSH PRIVILEGES;
