-- ============================================================
-- FixIt PDAS - Database Schema
-- Facility/Maintenance Job Request Management System
-- ISAT U Dumangas
--
-- HOW TO IMPORT (XAMPP / phpMyAdmin):
--   1. Start Apache + MySQL in the XAMPP Control Panel.
--   2. Open http://localhost/phpmyadmin
--   3. Click "Import" (or "SQL" tab), choose this file, click "Go".
--      This file creates the database itself, so you do NOT need
--      to create "fixit_pdas" manually first.
-- ============================================================

CREATE DATABASE IF NOT EXISTS `fixit_pdas`
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

USE `fixit_pdas`;

-- ------------------------------------------------------------
-- users
-- All active system accounts (already approved).
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `users` (
  `id`             INT AUTO_INCREMENT PRIMARY KEY,
  `first_name`     VARCHAR(100) NOT NULL,
  `middle_name`    VARCHAR(100) DEFAULT NULL,
  `last_name`      VARCHAR(100) NOT NULL,
  `ext_name`       VARCHAR(20)  DEFAULT NULL,
  `id_number`      VARCHAR(50)  DEFAULT NULL,
  `email`          VARCHAR(150) NOT NULL UNIQUE,
  `password_hash`  VARCHAR(255) NOT NULL,
  `role`           ENUM('superadmin','admin','campus_admin','faculty','staff','maintenance','technician') NOT NULL,
  `department`     VARCHAR(150) DEFAULT NULL,
  `office`         VARCHAR(150) DEFAULT NULL,
  `academic_rank`  VARCHAR(150) DEFAULT NULL,
  `contact_number` VARCHAR(30)  DEFAULT NULL,
  `gender`         VARCHAR(30)  DEFAULT NULL,
  `address`        TEXT         DEFAULT NULL,
  `birthday`       DATE         DEFAULT NULL,
  `age`            INT          DEFAULT NULL,
  -- id_photo_url holds a base64 data-URL of the registrant's ID. It used to be
  -- VARCHAR(500), which silently truncated every realistic photo to garbage
  -- because this MariaDB runs WITHOUT STRICT_TRANS_TABLES (see the ENUM
  -- VOCABULARY note below). MEDIUMTEXT holds 16MB; autoSetup widens any older
  -- VARCHAR column on boot.
  `id_photo_url`   MEDIUMTEXT   DEFAULT NULL,
  `status`         ENUM('active','inactive') NOT NULL DEFAULT 'active',
  `failed_login_attempts` INT NOT NULL DEFAULT 0,
  `locked_until`          DATETIME DEFAULT NULL,
  -- is_supervisor: designation flag set by System Administrator on faculty/staff.
  -- Supervisor is NOT a role; it is an admin-managed flag on this account.
  `is_supervisor`  TINYINT(1) NOT NULL DEFAULT 0,
  -- supervisor_id: the designated supervisor assigned to this Faculty/Staff member.
  `supervisor_id`  INT DEFAULT NULL,
  `availability_status` VARCHAR(30) NOT NULL DEFAULT 'available',
  `specialization`      VARCHAR(150) DEFAULT NULL,
  `role_title`          VARCHAR(150) DEFAULT NULL,
  `alt_email`           VARCHAR(150) DEFAULT NULL,
  `bio`                 TEXT DEFAULT NULL,
  `avatar_color`        VARCHAR(20) DEFAULT NULL,
  `term_start_year`     SMALLINT DEFAULT NULL,
  `term_end_year`       SMALLINT DEFAULT NULL,
  -- consent_at: timestamp when the user accepted the data privacy notice (RA 10173).
  `consent_at`     DATETIME DEFAULT NULL,
  `created_at`     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT `fk_user_supervisor` FOREIGN KEY (`supervisor_id`) REFERENCES `users`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ------------------------------------------------------------
-- user_supervisors
-- Many-to-many mapping allowing Superadmin to assign one or
-- multiple Immediate Supervisors to a user account.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `user_supervisors` (
  `user_id`       INT NOT NULL,
  `supervisor_id` INT NOT NULL,
  `created_at`    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`, `supervisor_id`),
  INDEX `idx_us_supervisor` (`supervisor_id`),
  CONSTRAINT `fk_us_user` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_us_supervisor` FOREIGN KEY (`supervisor_id`) REFERENCES `users`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ------------------------------------------------------------
-- organizational_units
-- Canonical registry of Academic Departments and Administrative
-- Offices, each strictly linked to one Immediate Supervisor
-- (registered user account) and their Academic Year term.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `organizational_units` (
  `id`                         INT AUTO_INCREMENT PRIMARY KEY,
  `type`                       ENUM('office','department') NOT NULL,
  `name`                       VARCHAR(150) NOT NULL,
  `supervisor_id`              INT DEFAULT NULL,
  `supervisor_term_start_year` SMALLINT DEFAULT NULL,
  `supervisor_term_end_year`   SMALLINT DEFAULT NULL,
  `is_archived`                BOOLEAN NOT NULL DEFAULT FALSE,
  `archived_at`                DATETIME DEFAULT NULL,
  `created_at`                 TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`                 TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY `uq_org_unit_type_name` (`type`, `name`),
  INDEX `idx_org_unit_supervisor` (`supervisor_id`),
  CONSTRAINT `fk_org_unit_supervisor` FOREIGN KEY (`supervisor_id`) REFERENCES `users`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ------------------------------------------------------------
-- registration_requests
-- Self-service sign-ups awaiting admin approval/rejection.
-- Approving a row here creates the matching row in `users`.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `registration_requests` (
  `id`               INT AUTO_INCREMENT PRIMARY KEY,
  `first_name`       VARCHAR(100) NOT NULL,
  `middle_name`      VARCHAR(100) DEFAULT NULL,
  `last_name`        VARCHAR(100) NOT NULL,
  `ext_name`         VARCHAR(20)  DEFAULT NULL,
  `id_number`        VARCHAR(50)  DEFAULT NULL,
  `email`            VARCHAR(150) NOT NULL UNIQUE,
  `password_hash`    VARCHAR(255) NOT NULL,
  `role`             ENUM('faculty','staff') NOT NULL,
  `department`       VARCHAR(150) DEFAULT NULL,
  `office`           VARCHAR(150) DEFAULT NULL,
  `contact_number`   VARCHAR(30)  DEFAULT NULL,
  `gender`           VARCHAR(30)  DEFAULT NULL,
  `address`          TEXT         DEFAULT NULL,
  `birthday`         DATE         DEFAULT NULL,
  `age`              INT          DEFAULT NULL,
  -- MEDIUMTEXT, not VARCHAR(500): see the note on `users`.`id_photo_url`.
  `id_photo_url`     MEDIUMTEXT   DEFAULT NULL,
  `is_supervisor`    TINYINT(1) NOT NULL DEFAULT 0,
  `status`           ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  `rejection_reason` VARCHAR(255) DEFAULT NULL,
  -- consent_at: timestamp when the registrant accepted the data privacy notice (RA 10173).
  `consent_at`       DATETIME DEFAULT NULL,
  `reviewed_by`      INT DEFAULT NULL,
  `reviewed_at`      TIMESTAMP NULL DEFAULT NULL,
  `created_at`       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `fk_regreq_reviewer` FOREIGN KEY (`reviewed_by`) REFERENCES `users`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ------------------------------------------------------------
-- campus_locations
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `campus_locations` (
  `id`          INT AUTO_INCREMENT PRIMARY KEY,
  `building`    VARCHAR(150) NOT NULL,
  `floor`       VARCHAR(50)  DEFAULT NULL,
  `room`        VARCHAR(100) DEFAULT NULL,
  -- qr_code: the payload printed on the room/building tag. Chapter 3 states the
  -- location table lists campus areas "together with their QR codes", so the
  -- column is part of the requirement, not an extra. The scanner accepts this
  -- raw value directly (see QrCodeScannerModal.jsx payload parsing).
  `qr_code`     VARCHAR(64)  DEFAULT NULL,
  `description` VARCHAR(255) DEFAULT NULL,
  `created_at`  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY `uq_cl_qr_code` (`qr_code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ------------------------------------------------------------
-- job_requests  (a.k.a. "requisitions")
-- ------------------------------------------------------------
-- THIS IS THE AUTHORITATIVE DEFINITION.
--
-- It used to describe only the original eight columns, while the 4-party
-- approval chain (supervisor_id, admin_approved, campus_admin_approved,
-- official_tracking_no, rejection_stage, …) existed solely as ensureColumn()
-- migrations in scripts/autoSetup.js. Those migrations ran only in the "table
-- already exists" branch, so importing this file on a clean database produced a
-- job_requests table that the INSERT in requisitionRoutes could not write to at
-- all. The table below is the post-migration shape, so a fresh import and a
-- migrated database are now identical.
--
-- ENUM VOCABULARY
-- `category` and `status` must be a superset of every value the application can
-- write (see REQUEST_CATEGORIES / REQUEST_STATUSES in scripts/autoSetup.js).
-- This MariaDB runs WITHOUT STRICT_TRANS_TABLES, so an ENUM value that does not
-- match is not rejected — it is silently stored as '' with no warning, and the
-- API still reports success. That failure mode previously destroyed the
-- category of every ticket except "Electrical". backend/tests/enumVocabulary.test.js
-- fails if these lists and the application's lists diverge.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `job_requests` (
  `id`                            INT AUTO_INCREMENT PRIMARY KEY,
  `ticket_no`                     VARCHAR(30) NOT NULL UNIQUE,
  `requester_id`                  INT NOT NULL,
  `location_id`                   INT DEFAULT NULL,
  `category`                      ENUM('Electrical','Air Conditioning','Mechanical','Water/Sanitary','Physical Structures','Drawing/Design','Safety & Compliance','Urgent Hazard') NOT NULL DEFAULT 'Electrical',
  `description`                   TEXT NOT NULL,
  `urgency_level`                 ENUM('Low Risk','Medium Risk','High Risk') NOT NULL DEFAULT 'Medium Risk',
  `request_type`                  ENUM('Standard Request','Urgent Request') NOT NULL DEFAULT 'Standard Request',
  `is_standard_form_filled`       BOOLEAN NOT NULL DEFAULT TRUE,
  `immediate_supervisor`          VARCHAR(150) DEFAULT NULL,
  -- photo_url: the optional photo the requester attaches to the request.
  -- Chapter 1 and Chapter 3 both require it ("submit a maintenance request with
  -- a photo"). It is stored inline as a base64 data-URL in MEDIUMTEXT. The list
  -- endpoint strips it so a page of tickets never carries a page of images.
  `photo_url`                     MEDIUMTEXT DEFAULT NULL,
  `photo_name`                    VARCHAR(255) DEFAULT NULL,
  `materials_used`                TEXT DEFAULT NULL,
  `completion_photo_url`          MEDIUMTEXT DEFAULT NULL,
  -- qr_code_ref: the campus_locations tag this request was filed against —
  -- scanned at intake, or composed from the room name when it was typed by
  -- hand. It is what lets a ticket be traced back to the physical tag on the
  -- wall, which is the whole point of printing the tags.
  `qr_code_ref`                   VARCHAR(64) DEFAULT NULL,
  `priority`                      ENUM('low','medium','high','urgent') NOT NULL DEFAULT 'medium',
  `status`                        ENUM('Draft','Pending Supervisor Approval','Pending','Under Review','For Verification','Pending Final Approval','Awaiting Signatures','Approved','Ongoing','On Hold','Returned','Completed','Rejected') NOT NULL DEFAULT 'Pending',
  `assigned_to`                   INT DEFAULT NULL,
  `approved_by`                   INT DEFAULT NULL,
  `scheduled_date`                DATE DEFAULT NULL,
  `scheduled_start_time`          TIME DEFAULT NULL,
  `scheduled_end_time`            TIME DEFAULT NULL,
  `assignment_status`             ENUM('unassigned','pending','accepted','declined') NOT NULL DEFAULT 'unassigned',
  `assignment_responded_at`       DATETIME DEFAULT NULL,
  `assignment_decline_remarks`    TEXT DEFAULT NULL,
  `last_declined_by`              VARCHAR(150) DEFAULT NULL,
  `verifier_id`                   INT DEFAULT NULL,
  `verification_status`           ENUM('unverified','verified','invalid') NOT NULL DEFAULT 'unverified',
  `verified_by`                   INT DEFAULT NULL,
  `verified_at`                   DATETIME DEFAULT NULL,
  `verification_remarks`          TEXT DEFAULT NULL,
  `completed_at`                  DATETIME DEFAULT NULL,
  `created_at`                    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`                    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `is_archived`                   BOOLEAN NOT NULL DEFAULT FALSE,
  `archived_at`                   DATETIME DEFAULT NULL,
  `is_replacement_flagged`        BOOLEAN NOT NULL DEFAULT FALSE,
  `replacement_reason`            TEXT DEFAULT NULL,
  `replacement_item_specs`        TEXT DEFAULT NULL,
  `replacement_procurement_status` VARCHAR(100) DEFAULT NULL,
  `replacement_disposition`       VARCHAR(20) DEFAULT 'replacement',
  `replacement_flagged_by`        VARCHAR(255) DEFAULT NULL,
  `replacement_flagged_at`        DATETIME DEFAULT NULL,
  `signed_form_confirmed`         BOOLEAN NOT NULL DEFAULT FALSE,
  `signed_form_confirmed_by`      INT DEFAULT NULL,
  `signed_form_confirmed_at`      DATETIME DEFAULT NULL,
  `urgent_assigned_at`            DATETIME DEFAULT NULL,
  `urgent_overdue_notified`       BOOLEAN NOT NULL DEFAULT FALSE,
  `idempotency_key`               VARCHAR(64) DEFAULT NULL,
  -- 4-party approval chain: requester -> Immediate Supervisor -> PDAS -> Campus Admin
  `requester_approved`            BOOLEAN NOT NULL DEFAULT FALSE,
  `requester_approved_at`         DATETIME DEFAULT NULL,
  `supervisor_id`                 INT DEFAULT NULL,
  `supervisor_approved`           BOOLEAN NOT NULL DEFAULT FALSE,
  `supervisor_approved_at`        DATETIME DEFAULT NULL,
  `supervisor_remarks`            TEXT DEFAULT NULL,
  `admin_approved`                BOOLEAN NOT NULL DEFAULT FALSE,
  `admin_approved_at`             DATETIME DEFAULT NULL,
  `admin_remarks`                 TEXT DEFAULT NULL,
  `admin_field_remarks`           TEXT DEFAULT NULL,
  `campus_admin_approved`         BOOLEAN NOT NULL DEFAULT FALSE,
  `campus_admin_approved_at`      DATETIME DEFAULT NULL,
  `campus_admin_remarks`          TEXT DEFAULT NULL,
  -- The control number printed on the signed QF-PDAS-DC-01 form. Issued from
  -- tracking_sequences with an atomic upsert, and overridable by hand, so it
  -- needs a unique index: two tickets must never carry the same control number
  -- on paper. MySQL permits many NULLs in a UNIQUE index, so un-numbered rows
  -- are unaffected.
  `official_tracking_no`          VARCHAR(50) DEFAULT NULL,
  `rejection_stage`               VARCHAR(50) DEFAULT NULL,
  `rejection_remarks`             TEXT DEFAULT NULL,
  -- request_details: JSON snapshot written by /:id/revise to preserve fields
  -- (title, location, scopeOfWorks) that are not top-level UPDATE columns.
  `request_details`               JSON DEFAULT NULL,
  CONSTRAINT `fk_jr_requester` FOREIGN KEY (`requester_id`) REFERENCES `users`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_jr_location`  FOREIGN KEY (`location_id`)  REFERENCES `campus_locations`(`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_jr_assignee`  FOREIGN KEY (`assigned_to`)  REFERENCES `users`(`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_jr_verifier`  FOREIGN KEY (`verifier_id`)  REFERENCES `users`(`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_jr_approver`  FOREIGN KEY (`approved_by`)  REFERENCES `users`(`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_jr_supervisor` FOREIGN KEY (`supervisor_id`) REFERENCES `users`(`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_jr_signed_by` FOREIGN KEY (`signed_form_confirmed_by`) REFERENCES `users`(`id`) ON DELETE SET NULL,
  UNIQUE KEY `uq_jr_official_tracking_no` (`official_tracking_no`),
  UNIQUE KEY `uq_jr_idempotency_key` (`idempotency_key`),
  INDEX `idx_jr_status` (`status`),
  INDEX `idx_jr_archived_status` (`is_archived`, `status`),
  INDEX `idx_jr_archived_created` (`is_archived`, `created_at`),
  INDEX `idx_jr_requester` (`requester_id`),
  INDEX `idx_jr_assignee` (`assigned_to`),
  INDEX `idx_jr_verifier` (`verifier_id`),
  INDEX `idx_jr_supervisor` (`supervisor_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ------------------------------------------------------------
-- job_request_status_history
-- Audit trail of status transitions, useful for defense Q&A.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `job_request_status_history` (
  `id`             INT AUTO_INCREMENT PRIMARY KEY,
  `job_request_id` INT NOT NULL,
  `from_status`    VARCHAR(50) DEFAULT NULL,
  `to_status`      VARCHAR(50) NOT NULL,
  `changed_by`     INT DEFAULT NULL,
  `remarks`        TEXT DEFAULT NULL,
  `created_at`     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `fk_hist_job`  FOREIGN KEY (`job_request_id`) REFERENCES `job_requests`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_hist_user` FOREIGN KEY (`changed_by`) REFERENCES `users`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ------------------------------------------------------------
-- evaluations (ISO/IEC 25010 Quality Characteristics)
-- Post-completion feedback on a job request.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `evaluations` (
  `id`                     INT AUTO_INCREMENT PRIMARY KEY,
  `job_request_id`         INT NOT NULL,
  `evaluated_by`           INT NOT NULL,
  `rating`                 TINYINT NOT NULL DEFAULT 5,
  `functional_suitability` TINYINT NOT NULL DEFAULT 5,
  `usability`              TINYINT NOT NULL DEFAULT 5,
  `reliability`            TINYINT NOT NULL DEFAULT 5,
  `performance_efficiency` TINYINT NOT NULL DEFAULT 5,
  `security`               TINYINT NOT NULL DEFAULT 5,
  `comments`               TEXT DEFAULT NULL,
  `consent`                TINYINT(1) DEFAULT 1,
  `client_type`            VARCHAR(50) DEFAULT 'Government',
  `region`                 VARCHAR(100) DEFAULT 'Region VI - Western Visayas',
  `service_availed`        VARCHAR(255) DEFAULT NULL,
  `cc1`                    VARCHAR(50) DEFAULT NULL,
  `cc2`                    VARCHAR(50) DEFAULT NULL,
  `cc3`                    VARCHAR(50) DEFAULT NULL,
  `sqd0`                   TINYINT DEFAULT NULL,
  `sqd1`                   TINYINT DEFAULT NULL,
  `sqd2`                   TINYINT DEFAULT NULL,
  `sqd3`                   TINYINT DEFAULT NULL,
  `sqd4`                   TINYINT DEFAULT NULL,
  `sqd5`                   TINYINT DEFAULT NULL,
  `sqd6`                   TINYINT DEFAULT NULL,
  `sqd7`                   TINYINT DEFAULT NULL,
  `sqd8`                   TINYINT DEFAULT NULL,
  `suggestions`            TEXT DEFAULT NULL,
  `csm_data`               JSON DEFAULT NULL,
  `csm_doc_code`           VARCHAR(40) DEFAULT NULL,
  `created_at`             TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `fk_eval_job`  FOREIGN KEY (`job_request_id`) REFERENCES `job_requests`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_eval_user` FOREIGN KEY (`evaluated_by`)   REFERENCES `users`(`id`) ON DELETE CASCADE,
  UNIQUE KEY `uq_eval_job_user` (`job_request_id`, `evaluated_by`),
  UNIQUE KEY `uq_eval_csm_doc_code` (`csm_doc_code`),
  CONSTRAINT `chk_eval_fs`  CHECK (`functional_suitability` BETWEEN 1 AND 5),
  CONSTRAINT `chk_eval_us`  CHECK (`usability` BETWEEN 1 AND 5),
  CONSTRAINT `chk_eval_rel` CHECK (`reliability` BETWEEN 1 AND 5),
  CONSTRAINT `chk_eval_pe`  CHECK (`performance_efficiency` BETWEEN 1 AND 5),
  CONSTRAINT `chk_eval_sec` CHECK (`security` BETWEEN 1 AND 5)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ------------------------------------------------------------
-- preventive_maintenance_schedules
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `preventive_maintenance_schedules` (
  `id`             INT AUTO_INCREMENT PRIMARY KEY,
  `title`          VARCHAR(255) NOT NULL,
  `category`       VARCHAR(100) NOT NULL,
  `scheduled_date` DATE NOT NULL,
  `time_window`    VARCHAR(100) DEFAULT '08:00 AM - 12:00 PM',
  `location`       VARCHAR(255) NOT NULL,
  `assigned_to`    INT DEFAULT NULL,
  `in_charge_name` VARCHAR(150) DEFAULT NULL,
  `status`                ENUM('Scheduled','In Progress','Completed','Cancelled') NOT NULL DEFAULT 'Scheduled',
  `description`           TEXT DEFAULT NULL,
  `recurrence`            VARCHAR(50) DEFAULT 'Quarterly',
  `reminder_lead`         VARCHAR(50) DEFAULT '1 day before',
  `completed_at`          DATETIME DEFAULT NULL,
  `completed_by`          INT DEFAULT NULL,
  `completion_notes`      TEXT DEFAULT NULL,
  `completion_photo`      MEDIUMTEXT DEFAULT NULL,
  `completion_photo_name` VARCHAR(255) DEFAULT NULL,
  `created_at`            TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `fk_pms_assigned` FOREIGN KEY (`assigned_to`) REFERENCES `users`(`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_pms_completed_by` FOREIGN KEY (`completed_by`) REFERENCES `users`(`id`) ON DELETE SET NULL,
  INDEX `idx_pms_status_date` (`status`, `scheduled_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ------------------------------------------------------------
-- messages / message_replies
-- Simple internal messaging between users.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `messages` (
  `id`             INT AUTO_INCREMENT PRIMARY KEY,
  `sender_id`      INT DEFAULT NULL,
  `recipient_id`   INT DEFAULT NULL,
  `contact_name`   VARCHAR(150) DEFAULT NULL,
  `contact_email`  VARCHAR(150) DEFAULT NULL,
  `control_no`     VARCHAR(60) DEFAULT NULL,
  `subject`        VARCHAR(255) NOT NULL,
  `body`           TEXT NOT NULL,
  `is_read`        BOOLEAN NOT NULL DEFAULT FALSE,
  `last_sender_id` INT DEFAULT NULL,
  `edited_at`      DATETIME DEFAULT NULL,
  `created_at`     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT `fk_msg_sender`    FOREIGN KEY (`sender_id`)    REFERENCES `users`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_msg_recipient` FOREIGN KEY (`recipient_id`) REFERENCES `users`(`id`) ON DELETE CASCADE,
  INDEX `idx_msg_recipient_read_updated` (`recipient_id`, `is_read`, `updated_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS `message_replies` (
  `id`         INT AUTO_INCREMENT PRIMARY KEY,
  `message_id` INT NOT NULL,
  `sender_id`  INT NOT NULL,
  `body`       TEXT NOT NULL,
  `edited_at`  DATETIME DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `fk_reply_message` FOREIGN KEY (`message_id`) REFERENCES `messages`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_reply_sender`  FOREIGN KEY (`sender_id`)  REFERENCES `users`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ------------------------------------------------------------
-- documents
-- Files attached to a job request (photos, reports, etc.)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `documents` (
  `id`             INT AUTO_INCREMENT PRIMARY KEY,
  `job_request_id` INT DEFAULT NULL,
  `uploaded_by`    INT NOT NULL,
  `file_name`      VARCHAR(255) NOT NULL,
  `file_path`      VARCHAR(500) NOT NULL,
  `file_type`      VARCHAR(100) DEFAULT NULL,
  `file_size`      INT UNSIGNED DEFAULT NULL,
  `created_at`     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `fk_doc_job`  FOREIGN KEY (`job_request_id`) REFERENCES `job_requests`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_doc_user` FOREIGN KEY (`uploaded_by`)    REFERENCES `users`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ------------------------------------------------------------
-- ticket_sequences
-- Atomic ticket number generation; prevents race conditions.
-- One row per year, incremented inside a transaction.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `ticket_sequences` (
  `year`    YEAR NOT NULL PRIMARY KEY,
  `last_no` INT  NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ------------------------------------------------------------
-- tracking_sequences
-- Atomic official tracking number generation upon final approval.
-- Prevents race conditions and tracking number conflicts.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `tracking_sequences` (
  `year`    YEAR NOT NULL PRIMARY KEY,
  `last_no` INT  NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ------------------------------------------------------------
-- csm_doc_sequences
-- Atomic per-program/office Feedback / CSM Document Code generation (QF-<CODE>-01).
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `csm_doc_sequences` (
  `unit_code` VARCHAR(24) NOT NULL PRIMARY KEY,
  `last_no`   INT         NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ------------------------------------------------------------
-- notifications
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `notifications` (
  `id`         INT AUTO_INCREMENT PRIMARY KEY,
  `user_id`    INT NOT NULL,
  `title`      VARCHAR(255) NOT NULL,
  `message`    TEXT NOT NULL,
  `link`       VARCHAR(255) DEFAULT NULL,
  `is_read`    BOOLEAN NOT NULL DEFAULT FALSE,
  `is_archived` BOOLEAN NOT NULL DEFAULT FALSE,
  `archived_at` DATETIME DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `fk_notif_user` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE,
  INDEX `idx_notif_user` (`user_id`),
  INDEX `idx_notif_archived` (`user_id`, `is_archived`),
  INDEX `idx_notif_user_archived_created` (`user_id`, `is_archived`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ------------------------------------------------------------
-- audit_log (Phase 2)
-- Who did what, when: status changes, approvals, archive, deletions.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `audit_log` (
  `id`         INT AUTO_INCREMENT PRIMARY KEY,
  `actor_id`   INT DEFAULT NULL,
  `action`     VARCHAR(100) NOT NULL,
  `entity`     VARCHAR(50) NOT NULL,
  `entity_id`  VARCHAR(50) DEFAULT NULL,
  `details`    TEXT DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  -- SET NULL, never CASCADE: the audit trail is the accountability record and
  -- must survive the deletion of the account that produced it.
  CONSTRAINT `fk_audit_actor` FOREIGN KEY (`actor_id`) REFERENCES `users`(`id`) ON DELETE SET NULL,
  INDEX `idx_audit_actor` (`actor_id`),
  INDEX `idx_audit_entity` (`entity`, `entity_id`),
  INDEX `idx_audit_created_at` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ------------------------------------------------------------
-- password_resets
-- Temporary cryptographically hashed OTP tokens for password reset verification
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `password_resets` (
  `id`         INT AUTO_INCREMENT PRIMARY KEY,
  `email`      VARCHAR(150) NOT NULL,
  `otp_hash`   VARCHAR(255) NOT NULL,
  `expires_at` DATETIME NOT NULL,
  `attempts`   INT NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_pwd_resets_email` (`email`),
  INDEX `idx_pwd_resets_expires` (`expires_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ------------------------------------------------------------
-- revoked_tokens
-- Persistent SHA-256 hashes of signed-out JWTs so logouts survive restarts.
-- Expired entries are pruned automatically.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `revoked_tokens` (
  `token_hash` CHAR(64) NOT NULL PRIMARY KEY,
  `expires_at` DATETIME NOT NULL,
  `revoked_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_revoked_tokens_expires` (`expires_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

