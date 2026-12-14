-- =====================================================================
-- ATC Operations Terminal  |  MySQL 8.x  |  database: atc
-- Run with:  mysql -u root -p < db/init.sql      (or: cd server && npm run db:init)
-- Safe to re-run: seed rows use INSERT IGNORE and the trigger is dropped first.
-- =====================================================================
CREATE DATABASE IF NOT EXISTS atc;
USE atc;

-- 1. Airports
CREATE TABLE IF NOT EXISTS airports (
    airport_code CHAR(3) PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    city VARCHAR(50) NOT NULL,
    country VARCHAR(50) NOT NULL,
    elevation_ft INT
);

-- 2. Airlines
CREATE TABLE IF NOT EXISTS airlines (
    airline_code CHAR(2) PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    callsign VARCHAR(50) UNIQUE NOT NULL
);

-- 3. Aircraft Fleet
CREATE TABLE IF NOT EXISTS aircraft (
    tail_number VARCHAR(15) PRIMARY KEY,
    airline_code CHAR(2) REFERENCES airlines(airline_code),
    model VARCHAR(50) NOT NULL,
    wake_turbulence_category CHAR(1) CHECK (wake_turbulence_category IN ('L', 'M', 'H', 'J'))
);

-- 4. Runways
CREATE TABLE IF NOT EXISTS runways (
    runway_id INT PRIMARY KEY,
    airport_code CHAR(3) REFERENCES airports(airport_code),
    designation VARCHAR(5) NOT NULL,
    length_ft INT NOT NULL,
    status VARCHAR(20) DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'CLOSED', 'MAINTENANCE'))
);

-- 5. Flights & Flight Plans
CREATE TABLE IF NOT EXISTS flights (
    flight_id INT PRIMARY KEY,
    flight_number VARCHAR(10) NOT NULL,
    tail_number VARCHAR(15) REFERENCES aircraft(tail_number),
    origin_airport CHAR(3) REFERENCES airports(airport_code),
    destination_airport CHAR(3) REFERENCES airports(airport_code),
    scheduled_departure TIMESTAMP NOT NULL,
    scheduled_arrival TIMESTAMP NOT NULL,
    assigned_runway_id INT REFERENCES runways(runway_id),
    flight_status VARCHAR(20) DEFAULT 'SCHEDULED'
        CHECK (flight_status IN ('SCHEDULED', 'TAXIING', 'AIRBORNE', 'LANDED', 'DIVERTED', 'CANCELLED'))
);

-- 6. Air Traffic Controllers
CREATE TABLE IF NOT EXISTS controllers (
    controller_id INT PRIMARY KEY,
    full_name VARCHAR(100) NOT NULL,
    badge_number VARCHAR(20) UNIQUE NOT NULL,
    station_airport CHAR(3) REFERENCES airports(airport_code),
    sector_role VARCHAR(30) CHECK (sector_role IN ('CLEARANCE', 'GROUND', 'TOWER', 'APPROACH', 'CENTER'))
);

-- 7. ATC Clearance & Radar Logs
CREATE TABLE IF NOT EXISTS atc_logs (
    log_id INT PRIMARY KEY,
    flight_id INT REFERENCES flights(flight_id),
    controller_id INT REFERENCES controllers(controller_id),
    event_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    clearance_type VARCHAR(30) NOT NULL,
    assigned_altitude_ft INT,
    assigned_heading INT CHECK (assigned_heading BETWEEN 0 AND 360),
    remarks TEXT
);

-- 8. Support tables for runway occupancy (60-second operations) and trigger messages.
--    (Extra tables only; the 7 core tables above are unchanged.)
CREATE TABLE IF NOT EXISTS runway_occupancy (
    occupancy_id INT AUTO_INCREMENT PRIMARY KEY,
    runway_id INT NOT NULL,
    flight_id INT,
    log_id INT,
    operation VARCHAR(30) NOT NULL,
    occupied_from DATETIME NOT NULL,
    occupied_until DATETIME NOT NULL,
    released TINYINT(1) NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS atc_notifications (
    notification_id INT AUTO_INCREMENT PRIMARY KEY,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    level VARCHAR(20) NOT NULL,
    runway_id INT,
    message VARCHAR(255) NOT NULL
);

-- View (MySQL CONCAT syntax)
CREATE OR REPLACE VIEW atc_activity_summary AS
SELECT 
    l.log_id,
    l.event_time,
    c.full_name AS controller_name,
    c.station_airport,
    c.sector_role,
    f.flight_number,
    CONCAT(f.origin_airport, ' -> ', f.destination_airport) AS route,
    l.clearance_type,
    l.remarks
FROM atc_logs l
JOIN controllers c ON l.controller_id = c.controller_id
JOIN flights f ON l.flight_id = f.flight_id;

-- Drop the trigger BEFORE seeding so historical CANCELLED/DIVERTED flights on
-- CLOSED/MAINTENANCE runways insert cleanly (also makes this script re-runnable).
DROP TRIGGER IF EXISTS trg_prevent_closed_runway;
DROP TRIGGER IF EXISTS trg_runway_must_match_origin;
DROP TRIGGER IF EXISTS trg_runway_must_match_origin_upd;
DROP TRIGGER IF EXISTS trg_runway_occupancy_guard;
DROP TRIGGER IF EXISTS trg_runway_occupy_after_log;
DROP TRIGGER IF EXISTS trg_runway_reopen_notice;

-- =====================================================================
-- SEED DATA (15 tuples per table)
-- =====================================================================
INSERT IGNORE INTO airports (airport_code, name, city, country, elevation_ft) VALUES
('BLR', 'Kempegowda International Airport', 'Bengaluru', 'India', 3000),
('DEL', 'Indira Gandhi International Airport', 'New Delhi', 'India', 777),
('BOM', 'Chhatrapati Shivaji Maharaj International Airport', 'Mumbai', 'India', 39),
('MAA', 'Chennai International Airport', 'Chennai', 'India', 52),
('HYD', 'Rajiv Gandhi International Airport', 'Hyderabad', 'India', 2024),
('CCU', 'Netaji Subhas Chandra Bose International Airport', 'Kolkata', 'India', 16),
('COK', 'Cochin International Airport', 'Kochi', 'India', 30),
('AMD', 'Sardar Vallabhbhai Patel International Airport', 'Ahmedabad', 'India', 189),
('GOI', 'Dabolim Airport', 'Goa', 'India', 150),
('PNQ', 'Pune Airport', 'Pune', 'India', 1942),
('DXB', 'Dubai International Airport', 'Dubai', 'United Arab Emirates', 62),
('SIN', 'Singapore Changi Airport', 'Singapore', 'Singapore', 22),
('LHR', 'London Heathrow Airport', 'London', 'United Kingdom', 83),
('JFK', 'John F. Kennedy International Airport', 'New York', 'United States', 13),
('FRA', 'Frankfurt Airport', 'Frankfurt', 'Germany', 364);

INSERT IGNORE INTO airlines (airline_code, name, callsign) VALUES
('AI', 'Air India', 'AIRINDIA'),
('6E', 'IndiGo', 'IFLY'),
('UK', 'Vistara', 'VISTARA'),
('SG', 'SpiceJet', 'SPICEJET'),
('QP', 'Akasa Air', 'AKASA'),
('IX', 'Air India Express', 'EXPRESS INDIA'),
('I5', 'AIX Connect', 'RED KNIGHT'),
('EK', 'Emirates', 'EMIRATES'),
('SQ', 'Singapore Airlines', 'SINGAPORE'),
('BA', 'British Airways', 'SPEEDBIRD'),
('LH', 'Lufthansa', 'LUFTHANSA'),
('AA', 'American Airlines', 'AMERICAN'),
('QR', 'Qatar Airways', 'QATARI'),
('EY', 'Etihad Airways', 'ETIHAD'),
('G8', 'Go First', 'GOAIR');

INSERT IGNORE INTO aircraft (tail_number, airline_code, model, wake_turbulence_category) VALUES
('VT-ANA', 'AI', 'Airbus A320neo', 'M'),
('VT-ANB', 'AI', 'Boeing 787-8 Dreamliner', 'H'),
('VT-IGA', '6E', 'Airbus A320neo', 'M'),
('VT-IGB', '6E', 'ATR 72-600', 'L'),
('VT-TNA', 'UK', 'Airbus A321neo', 'M'),
('VT-SGA', 'SG', 'Boeing 737-800', 'M'),
('VT-AKA', 'QP', 'Boeing 737 MAX 8', 'M'),
('VT-IXA', 'IX', 'Boeing 737-800', 'M'),
('VT-RKA', 'I5', 'Airbus A320', 'M'),
('A6-EDA', 'EK', 'Airbus A380-800', 'J'),
('9V-SMA', 'SQ', 'Airbus A350-900', 'H'),
('G-XWBA', 'BA', 'Airbus A350-1000', 'H'),
('D-AIXA', 'LH', 'Airbus A350-900', 'H'),
('N717AN', 'AA', 'Boeing 777-300ER', 'H'),
('A7-BAA', 'QR', 'Airbus A350-900', 'H');

INSERT IGNORE INTO runways (runway_id, airport_code, designation, length_ft, status) VALUES
(101, 'BLR', '09L', 13000, 'OPEN'),
(102, 'BLR', '09R', 12000, 'OPEN'),
(103, 'DEL', '11L', 14534, 'OPEN'),
(104, 'BOM', '09', 11300, 'MAINTENANCE'),
(105, 'MAA', '07', 10000, 'OPEN'),
(106, 'HYD', '09R', 13976, 'OPEN'),
(107, 'CCU', '01L', 11900, 'OPEN'),
(108, 'COK', '09', 11200, 'OPEN'),
(109, 'AMD', '05', 11811, 'CLOSED'),
(110, 'GOI', '08', 9200, 'OPEN'),
(111, 'PNQ', '10', 8700, 'OPEN'),
(112, 'DXB', '12L', 14764, 'OPEN'),
(113, 'SIN', '02L', 13200, 'CLOSED'),
(114, 'LHR', '27L', 12802, 'OPEN'),
(115, 'JFK', '04L', 12079, 'OPEN');

INSERT IGNORE INTO flights (flight_id, flight_number, tail_number, origin_airport, destination_airport,
    scheduled_departure, scheduled_arrival, assigned_runway_id, flight_status) VALUES
(1,  'AI501',  'VT-ANA', 'BLR', 'DEL', '2026-12-07 06:00:00', '2026-12-07 08:45:00', 101, 'AIRBORNE'),
(2,  '6E203',  'VT-IGA', 'DEL', 'BOM', '2026-12-07 07:00:00', '2026-12-07 09:10:00', 103, 'AIRBORNE'),
(3,  'UK811',  'VT-TNA', 'BOM', 'BLR', '2026-12-07 07:30:00', '2026-12-07 09:10:00', 104, 'CANCELLED'),
(4,  'SG102',  'VT-SGA', 'AMD', 'DEL', '2026-12-07 08:15:00', '2026-12-07 09:50:00', 109, 'CANCELLED'),
(5,  'QP1332', 'VT-AKA', 'PNQ', 'BLR', '2026-12-07 08:30:00', '2026-12-07 10:05:00', 111, 'TAXIING'),
(6,  'IX345',  'VT-IXA', 'COK', 'DXB', '2026-12-07 09:00:00', '2026-12-07 12:30:00', 108, 'AIRBORNE'),
(7,  '6E6112', 'VT-IGB', 'HYD', 'MAA', '2026-12-07 13:00:00', '2026-12-07 14:15:00', 106, 'SCHEDULED'),
(8,  'EK569',  'A6-EDA', 'DXB', 'BLR', '2026-12-07 03:00:00', '2026-12-07 08:10:00', 112, 'LANDED'),
(9,  'SQ423',  '9V-SMA', 'SIN', 'BLR', '2026-12-07 01:30:00', '2026-12-07 05:00:00', 113, 'DIVERTED'),
(10, 'BA119',  'G-XWBA', 'LHR', 'BLR', '2026-12-07 05:30:00', '2026-12-07 17:30:00', 114, 'AIRBORNE'),
(11, 'LH754',  'D-AIXA', 'DEL', 'FRA', '2026-12-07 02:00:00', '2026-12-07 10:05:00', 103, 'LANDED'),
(12, 'AA292',  'N717AN', 'JFK', 'LHR', '2026-12-07 10:00:00', '2026-12-07 18:00:00', 115, 'AIRBORNE'),
(13, 'QR570',  'A7-BAA', 'CCU', 'DXB', '2026-12-07 11:00:00', '2026-12-07 15:15:00', 107, 'TAXIING'),
(14, 'I5732',  'VT-RKA', 'MAA', 'CCU', '2026-12-07 15:00:00', '2026-12-07 17:00:00', 105, 'SCHEDULED'),
(15, 'AI102',  'VT-ANB', 'BOM', 'JFK', '2026-12-07 02:30:00', '2026-12-07 14:00:00', 104, 'DIVERTED');

INSERT IGNORE INTO controllers (controller_id, full_name, badge_number, station_airport, sector_role) VALUES
(1,  'Anil Kumar',       'ATC-1001', 'BLR', 'TOWER'),
(2,  'Priya Nair',       'ATC-1002', 'BLR', 'GROUND'),
(3,  'Rohit Sharma',     'ATC-1003', 'DEL', 'TOWER'),
(4,  'Meera Iyer',       'ATC-1004', 'BOM', 'APPROACH'),
(5,  'Karthik Raman',    'ATC-1005', 'MAA', 'CENTER'),
(6,  'Sana Khan',        'ATC-1006', 'HYD', 'CLEARANCE'),
(7,  'Debashis Roy',     'ATC-1007', 'CCU', 'TOWER'),
(8,  'Joseph Mathew',    'ATC-1008', 'COK', 'GROUND'),
(9,  'Hiren Patel',      'ATC-1009', 'AMD', 'TOWER'),
(10, 'Savio D''Souza',   'ATC-1010', 'GOI', 'APPROACH'),
(11, 'Aditya Kulkarni',  'ATC-1011', 'PNQ', 'GROUND'),
(12, 'Omar Al Farsi',    'ATC-1012', 'DXB', 'CENTER'),
(13, 'Li Wei Tan',       'ATC-1013', 'SIN', 'APPROACH'),
(14, 'James Whitmore',   'ATC-1014', 'LHR', 'TOWER'),
(15, 'Hans Mueller',     'ATC-1015', 'FRA', 'CLEARANCE');

INSERT IGNORE INTO atc_logs (log_id, flight_id, controller_id, event_time, clearance_type,
    assigned_altitude_ft, assigned_heading, remarks) VALUES
(1,  1,  2,  '2026-12-07 05:45:00', 'CLEARANCE',       5000,  90,   'Cleared to DEL via flight-planned route, squawk 4521.'),
(2,  1,  2,  '2026-12-07 05:52:00', 'TAXI',            NULL,  90,   'Taxi to holding point runway 09L via Alpha.'),
(3,  1,  1,  '2026-12-07 06:00:00', 'TAKEOFF',         3000,  90,   'Runway 09L, wind 080/08, cleared for takeoff.'),
(4,  1,  1,  '2026-12-07 06:20:00', 'ALTITUDE_CHANGE', 35000, 340,  'Climb and maintain FL350.'),
(5,  2,  3,  '2026-12-07 06:45:00', 'CLEARANCE',       6000,  110,  'Cleared to BOM, departure via SID.'),
(6,  2,  3,  '2026-12-07 07:00:00', 'TAKEOFF',         5000,  110,  'Runway 11L cleared for takeoff.'),
(7,  2,  4,  '2026-12-07 08:20:00', 'ALTITUDE_CHANGE', 28000, 200,  'Descend to FL280, expect vectors ILS.'),
(8,  5,  11, '2026-12-07 08:20:00', 'TAXI',            NULL,  100,  'Taxi via Bravo to runway 10.'),
(9,  6,  8,  '2026-12-07 08:55:00', 'TAKEOFF',         4000,  270,  'Cleared for takeoff runway 09, turn right after departure.'),
(10, 6,  12, '2026-12-07 10:30:00', 'ALTITUDE_CHANGE', 38000, 280,  'Climb FL380, direct to waypoint.'),
(11, 10, 14, '2026-12-07 05:30:00', 'TAKEOFF',         3000,  270,  'Runway 27L cleared for takeoff.'),
(12, 10, 1,  '2026-12-07 15:50:00', 'LANDING',         3000,  90,   'Inbound BLR, cleared to land runway 09L.'),
(13, 8,  1,  '2026-12-07 08:05:00', 'LANDING',         2500,  270,  'Cleared to land runway 09L, vacate via exit Charlie.'),
(14, 9,  13, '2026-12-07 02:10:00', 'DIVERSION',       20000, 45,   'Runway 02L closed, divert to alternate.'),
(15, 12, 14, '2026-12-07 14:00:00', 'ALTITUDE_CHANGE', 41000, 90,   'Climb FL410, oceanic clearance received.');

-- Trigger (MySQL BEFORE INSERT safety check) - created AFTER seeding
DROP TRIGGER IF EXISTS trg_prevent_closed_runway;
DELIMITER //
CREATE TRIGGER trg_prevent_closed_runway
BEFORE INSERT ON flights
FOR EACH ROW
BEGIN
    DECLARE rwy_status VARCHAR(20);

    SELECT status INTO rwy_status
    FROM runways
    WHERE runway_id = NEW.assigned_runway_id;

    IF rwy_status <> 'OPEN' THEN
        SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'Cannot assign flight: the selected runway is not OPEN.';
    END IF;
END //
DELIMITER ;

-- Trigger 2: the assigned runway must belong to the flight's ORIGIN airport.
DROP TRIGGER IF EXISTS trg_runway_must_match_origin;
DELIMITER //
CREATE TRIGGER trg_runway_must_match_origin
BEFORE INSERT ON flights
FOR EACH ROW
BEGIN
    DECLARE rwy_airport CHAR(3);
    DECLARE v_msg VARCHAR(255);

    IF NEW.assigned_runway_id IS NOT NULL THEN
        SELECT airport_code INTO rwy_airport
        FROM runways
        WHERE runway_id = NEW.assigned_runway_id;

        IF rwy_airport IS NOT NULL AND rwy_airport <> NEW.origin_airport THEN
            SET v_msg = CONCAT('Runway ', NEW.assigned_runway_id, ' is located at ', rwy_airport,
                ', not at origin airport ', NEW.origin_airport, '. Choose a runway at the origin.');
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_msg;
        END IF;
    END IF;
END //
DELIMITER ;

-- Same rule when a flight's runway or origin is changed later.
DROP TRIGGER IF EXISTS trg_runway_must_match_origin_upd;
DELIMITER //
CREATE TRIGGER trg_runway_must_match_origin_upd
BEFORE UPDATE ON flights
FOR EACH ROW
BEGIN
    DECLARE rwy_airport CHAR(3);
    DECLARE v_msg VARCHAR(255);

    IF NEW.assigned_runway_id IS NOT NULL
       AND (NOT (NEW.assigned_runway_id <=> OLD.assigned_runway_id)
            OR NOT (NEW.origin_airport <=> OLD.origin_airport)) THEN
        SELECT airport_code INTO rwy_airport
        FROM runways
        WHERE runway_id = NEW.assigned_runway_id;

        IF rwy_airport IS NOT NULL AND rwy_airport <> NEW.origin_airport THEN
            SET v_msg = CONCAT('Runway ', NEW.assigned_runway_id, ' is located at ', rwy_airport,
                ', not at origin airport ', NEW.origin_airport, '. Choose a runway at the origin.');
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_msg;
        END IF;
    END IF;
END //
DELIMITER ;

-- Trigger 3: TAXI / TAKEOFF / LANDING clearances are refused while the flight's runway
-- is not OPEN or is still occupied by another operation.
DROP TRIGGER IF EXISTS trg_runway_occupancy_guard;
DELIMITER //
CREATE TRIGGER trg_runway_occupancy_guard
BEFORE INSERT ON atc_logs
FOR EACH ROW
BEGIN
    DECLARE rwy INT;
    DECLARE rwy_status VARCHAR(20);
    DECLARE busy_until DATETIME;
    DECLARE busy_op VARCHAR(30);
    DECLARE v_msg VARCHAR(255);

    IF NEW.clearance_type IN ('TAXI', 'TAKEOFF', 'LANDING') THEN
        SELECT assigned_runway_id INTO rwy FROM flights WHERE flight_id = NEW.flight_id;

        IF rwy IS NOT NULL THEN
            SELECT status INTO rwy_status FROM runways WHERE runway_id = rwy;
            IF rwy_status <> 'OPEN' THEN
                SET v_msg = CONCAT('Cannot clear ', NEW.clearance_type, ': runway ', rwy, ' is ', rwy_status, '.');
                SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_msg;
            END IF;

            SELECT occupied_until, operation INTO busy_until, busy_op
            FROM runway_occupancy
            WHERE runway_id = rwy AND occupied_until > NOW()
            ORDER BY occupied_until DESC
            LIMIT 1;

            IF busy_until IS NOT NULL THEN
                SET v_msg = CONCAT('Runway ', rwy, ' is OCCUPIED by a ', busy_op,
                    ' until ', DATE_FORMAT(busy_until, '%H:%i:%s'), '. Hold position.');
                SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_msg;
            END IF;
        END IF;
    END IF;
END //
DELIMITER ;

-- Trigger 4: an accepted TAXI / TAKEOFF / LANDING occupies the runway for 60 seconds
-- and records a message for the UI.
DROP TRIGGER IF EXISTS trg_runway_occupy_after_log;
DELIMITER //
CREATE TRIGGER trg_runway_occupy_after_log
AFTER INSERT ON atc_logs
FOR EACH ROW
BEGIN
    DECLARE rwy INT;
    DECLARE msg VARCHAR(255);

    IF NEW.clearance_type IN ('TAXI', 'TAKEOFF', 'LANDING') THEN
        SELECT assigned_runway_id INTO rwy FROM flights WHERE flight_id = NEW.flight_id;

        IF rwy IS NOT NULL THEN
            INSERT INTO runway_occupancy (runway_id, flight_id, log_id, operation, occupied_from, occupied_until)
            VALUES (rwy, NEW.flight_id, NEW.log_id, NEW.clearance_type, NOW(), NOW() + INTERVAL 60 SECOND);

            SELECT CONCAT('Runway ', r.runway_id, ' (', r.airport_code, ' ', r.designation, ') OCCUPIED for 60s by ',
                          NEW.clearance_type, ' of ', f.flight_number, '. Auto-reopens at ',
                          DATE_FORMAT(NOW() + INTERVAL 60 SECOND, '%H:%i:%s'), '.')
            INTO msg
            FROM flights f
            JOIN runways r ON r.runway_id = f.assigned_runway_id
            WHERE f.flight_id = NEW.flight_id;

            INSERT INTO atc_notifications (level, runway_id, message) VALUES ('OCCUPIED', rwy, msg);
        END IF;
    END IF;
END //
DELIMITER ;

-- Trigger 5: when an occupancy expires (released 0 -> 1) the runway reopens and a message is recorded.
DROP TRIGGER IF EXISTS trg_runway_reopen_notice;
DELIMITER //
CREATE TRIGGER trg_runway_reopen_notice
AFTER UPDATE ON runway_occupancy
FOR EACH ROW
BEGIN
    IF OLD.released = 0 AND NEW.released = 1 THEN
        INSERT INTO atc_notifications (level, runway_id, message)
        VALUES ('REOPENED', NEW.runway_id,
                CONCAT('Runway ', NEW.runway_id, ' REOPENED - ', NEW.operation, ' complete, runway available again.'));
    END IF;
END //
DELIMITER ;


-- =====================================================================
-- STORED PROCEDURES (MySQL 8.x transactional operations)
-- =====================================================================
DROP PROCEDURE IF EXISTS sp_schedule_flight;
DELIMITER //
CREATE PROCEDURE sp_schedule_flight(
    IN p_flight_id INT,
    IN p_flight_number VARCHAR(10),
    IN p_tail_number VARCHAR(15),
    IN p_origin_airport CHAR(3),
    IN p_destination_airport CHAR(3),
    IN p_scheduled_departure TIMESTAMP,
    IN p_scheduled_arrival TIMESTAMP,
    IN p_assigned_runway_id INT,
    IN p_flight_status VARCHAR(20)
)
BEGIN
    INSERT INTO flights (
        flight_id, flight_number, tail_number, origin_airport, destination_airport,
        scheduled_departure, scheduled_arrival, assigned_runway_id, flight_status
    ) VALUES (
        p_flight_id, p_flight_number, p_tail_number, p_origin_airport, p_destination_airport,
        p_scheduled_departure, p_scheduled_arrival, p_assigned_runway_id,
        COALESCE(NULLIF(p_flight_status, ''), 'SCHEDULED')
    );

    SELECT f.*, ac.model AS aircraft_model, al.name AS airline, rw.designation AS runway
    FROM flights f
    LEFT JOIN aircraft ac ON f.tail_number = ac.tail_number
    LEFT JOIN airlines al ON ac.airline_code = al.airline_code
    LEFT JOIN runways rw ON f.assigned_runway_id = rw.runway_id
    WHERE f.flight_id = p_flight_id;
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS sp_issue_clearance;
DELIMITER //
CREATE PROCEDURE sp_issue_clearance(
    IN p_log_id INT,
    IN p_flight_id INT,
    IN p_controller_id INT,
    IN p_event_time TIMESTAMP,
    IN p_clearance_type VARCHAR(30),
    IN p_assigned_altitude_ft INT,
    IN p_assigned_heading INT,
    IN p_remarks TEXT
)
BEGIN
    INSERT INTO atc_logs (
        log_id, flight_id, controller_id, event_time,
        clearance_type, assigned_altitude_ft, assigned_heading, remarks
    ) VALUES (
        p_log_id, p_flight_id, p_controller_id, COALESCE(p_event_time, CURRENT_TIMESTAMP),
        p_clearance_type, p_assigned_altitude_ft, p_assigned_heading, p_remarks
    );

    SELECT * FROM atc_logs WHERE log_id = p_log_id;
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS sp_update_flight_status;
DELIMITER //
CREATE PROCEDURE sp_update_flight_status(
    IN p_flight_id INT,
    IN p_status VARCHAR(20)
)
BEGIN
    UPDATE flights SET flight_status = p_status WHERE flight_id = p_flight_id;
    SELECT * FROM flights WHERE flight_id = p_flight_id;
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS sp_update_runway_status;
DELIMITER //
CREATE PROCEDURE sp_update_runway_status(
    IN p_runway_id INT,
    IN p_status VARCHAR(20)
)
BEGIN
    UPDATE runways SET status = p_status WHERE runway_id = p_runway_id;
    IF ROW_COUNT() > 0 THEN
        INSERT INTO atc_notifications (level, runway_id, message)
        SELECT
            IF(status = 'OPEN', 'REOPENED', 'STATUS'),
            runway_id,
            CONCAT('Runway ', runway_id, ' (', airport_code, ' ', designation, ') status changed to ', status, '.')
        FROM runways
        WHERE runway_id = p_runway_id;
    END IF;
    SELECT * FROM runways WHERE runway_id = p_runway_id;
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS sp_release_expired_runways;
DELIMITER //
CREATE PROCEDURE sp_release_expired_runways()
BEGIN
    UPDATE runway_occupancy
    SET released = 1
    WHERE released = 0 AND occupied_until <= NOW();
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS sp_get_dashboard_kpis;
DELIMITER //
CREATE PROCEDURE sp_get_dashboard_kpis()
BEGIN
    SELECT
        (SELECT COUNT(*) FROM flights WHERE flight_status IN ('AIRBORNE', 'TAXIING')) AS active_flights,
        (SELECT COUNT(*) FROM flights WHERE flight_status = 'AIRBORNE') AS airborne,
        (SELECT COUNT(*) FROM flights WHERE flight_status = 'TAXIING') AS taxiing,
        (SELECT COUNT(*) FROM runways WHERE status = 'OPEN') AS runways_open,
        (SELECT COUNT(*) FROM runways WHERE status <> 'OPEN') AS runways_unavailable,
        (SELECT COUNT(*) FROM controllers) AS controllers_on_duty,
        (SELECT COUNT(*) FROM atc_logs) AS clearances_logged,
        (SELECT COUNT(*) FROM runways WHERE status = 'OPEN') AS open_runways,
        (SELECT COUNT(*) FROM runways WHERE status <> 'OPEN') AS unavailable_runways,
        (SELECT COUNT(*) FROM controllers) AS total_controllers,
        (SELECT COUNT(*) FROM atc_logs) AS total_clearances,
        (SELECT COALESCE(ROUND(AVG(assigned_altitude_ft), 0), 0) FROM atc_logs WHERE assigned_altitude_ft IS NOT NULL) AS avg_cruise_altitude;
END //
DELIMITER ;
