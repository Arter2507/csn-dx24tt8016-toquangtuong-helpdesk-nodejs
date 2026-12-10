-- Trạm Hỗ Trợ - schema MySQL 8.4 trích từ Prisma migration.
-- Chạy trong database trống đang được chọn. Với Docker, ưu tiên Prisma migrate deploy.
-- Tạo quản trị viên qua scripts/create-admin.js và nhập FAQ qua scripts/import-faq.js.


/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!50503 SET NAMES utf8mb4 */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_UNIQUE_CHECKS=@@UNIQUE_CHECKS, UNIQUE_CHECKS=0 */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `access_roles` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` tinyint unsigned NOT NULL,
  `name` varchar(80) NOT NULL,
  `base_role` enum('ADMIN','DISPATCHER','TECHNICIAN','USER') NOT NULL,
  `permissions` json NOT NULL,
  `archived_at` datetime(3) DEFAULT NULL,
  `description` varchar(500) NOT NULL DEFAULT '',
  `data_scope` enum('PERSONAL','DEPARTMENT','ORGANIZATION') DEFAULT NULL,
  `task_scope` enum('PERSONAL','DEPARTMENT','ORGANIZATION') DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_access_roles_name` (`organization_id`,`name`),
  UNIQUE KEY `uq_access_roles_id` (`organization_id`,`id`),
  CONSTRAINT `fk_access_roles_org` FOREIGN KEY (`organization_id`) REFERENCES `organizations` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `auth_sessions` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `user_id` bigint unsigned NOT NULL,
  `refresh_token_hash` char(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `expires_at` datetime(3) NOT NULL,
  `revoked_at` datetime(3) DEFAULT NULL,
  `created_at` datetime(3) NOT NULL,
  `updated_at` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `auth_sessions_refresh_token_hash_key` (`refresh_token_hash`),
  KEY `idx_auth_sessions_user_revoked` (`user_id`,`revoked_at`),
  CONSTRAINT `auth_sessions_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `bot_scenarios` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` tinyint unsigned NOT NULL,
  `seed_key` varchar(30) DEFAULT NULL,
  `category_id` bigint unsigned DEFAULT NULL,
  `author_id` bigint unsigned DEFAULT NULL,
  `source_id` bigint unsigned DEFAULT NULL,
  `source_version` int unsigned DEFAULT NULL,
  `version` int unsigned NOT NULL DEFAULT '1',
  `name` varchar(120) NOT NULL,
  `keywords` json NOT NULL,
  `response` text NOT NULL,
  `response_en` text,
  `article_id` bigint unsigned DEFAULT NULL,
  `quick_replies` json NOT NULL,
  `hits` int unsigned NOT NULL DEFAULT '0',
  `state` enum('ACTIVE','DISABLED','PROPOSED','ARCHIVED') NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_bot_seed` (`organization_id`,`seed_key`),
  KEY `idx_bot_org_state` (`organization_id`,`state`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `categories` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `code` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `is_active` tinyint(1) NOT NULL DEFAULT '1',
  `created_at` datetime(3) NOT NULL,
  `updated_at` datetime(3) NOT NULL,
  `parent_id` bigint unsigned DEFAULT NULL,
  `require_resolution_image` tinyint(1) NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`),
  UNIQUE KEY `categories_code_key` (`code`),
  KEY `idx_categories_parent` (`parent_id`),
  CONSTRAINT `fk_categories_parent` FOREIGN KEY (`parent_id`) REFERENCES `categories` (`id`) ON DELETE SET NULL ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `content_types` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` tinyint unsigned NOT NULL,
  `name` varchar(80) NOT NULL,
  `base_type` enum('GUIDE','PROCEDURE','ANNOUNCEMENT') NOT NULL,
  `seed_key` varchar(20) DEFAULT NULL,
  `is_active` tinyint(1) NOT NULL DEFAULT '1',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_content_type_name` (`organization_id`,`name`),
  UNIQUE KEY `uq_content_type_seed` (`organization_id`,`seed_key`),
  CONSTRAINT `fk_content_type_org` FOREIGN KEY (`organization_id`) REFERENCES `organizations` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `default_access_roles` (
  `organization_id` tinyint unsigned NOT NULL,
  `role` enum('ADMIN','DISPATCHER','TECHNICIAN','USER') NOT NULL,
  `description` varchar(500) NOT NULL DEFAULT '',
  `extra_permissions` json NOT NULL,
  `is_active` tinyint(1) NOT NULL DEFAULT '1',
  PRIMARY KEY (`organization_id`,`role`),
  CONSTRAINT `fk_default_access_roles_org` FOREIGN KEY (`organization_id`) REFERENCES `organizations` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
SET @saved_cs_client     = @@character_set_client;
/*!50503 SET character_set_client = utf8mb4 */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `inbound_ticket_mail` (
  `fingerprint` char(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `ticket_id` bigint unsigned DEFAULT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`fingerprint`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `knowledge_article_activity` (
  `article_id` bigint unsigned NOT NULL,
  `user_id` bigint unsigned NOT NULL,
  `viewed` tinyint(1) NOT NULL DEFAULT '0',
  `helpful` tinyint(1) DEFAULT NULL,
  PRIMARY KEY (`article_id`,`user_id`),
  KEY `fk_kb_activity_user` (`user_id`),
  CONSTRAINT `fk_kb_activity_article` FOREIGN KEY (`article_id`) REFERENCES `knowledge_articles` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_kb_activity_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `knowledge_article_feedback` (
  `article_id` bigint unsigned NOT NULL,
  `user_id` bigint unsigned NOT NULL,
  `reason` varchar(20) NOT NULL,
  `body` varchar(1000) NOT NULL,
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`article_id`,`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `knowledge_articles` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `category_id` bigint unsigned DEFAULT NULL,
  `title` varchar(255) NOT NULL,
  `body` longtext NOT NULL,
  `visibility` enum('PUBLIC','INTERNAL') NOT NULL DEFAULT 'INTERNAL',
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `archived_at` datetime(3) DEFAULT NULL,
  `images` json DEFAULT NULL,
  `organization_id` tinyint unsigned NOT NULL,
  `author_id` bigint unsigned DEFAULT NULL,
  `status` enum('DRAFT','PENDING_REVIEW','PUBLISHED') NOT NULL DEFAULT 'PUBLISHED',
  `source_article_id` bigint unsigned DEFAULT NULL,
  `source_updated_at` datetime(3) DEFAULT NULL,
  `content_type` enum('FAQ','GUIDE','PROCEDURE','ANNOUNCEMENT') NOT NULL DEFAULT 'GUIDE',
  `tags` json DEFAULT NULL,
  `cover_image` mediumtext,
  `short_summary` varchar(500) NOT NULL DEFAULT '',
  `featured` tinyint(1) NOT NULL DEFAULT '0',
  `related_guide_id` bigint unsigned DEFAULT NULL,
  `faq_order` int unsigned NOT NULL DEFAULT '0',
  `content_type_id` bigint unsigned DEFAULT NULL,
  `faq_pinned_at` datetime(3) DEFAULT NULL,
  `incident_until` datetime(3) DEFAULT NULL,
  `external_id` varchar(100) DEFAULT NULL,
  `slug` varchar(160) DEFAULT NULL,
  `error_code` varchar(50) DEFAULT NULL,
  `priority` enum('LOW','MEDIUM','HIGH','URGENT') NOT NULL DEFAULT 'MEDIUM',
  `image_ref` varchar(500) DEFAULT NULL,
  `author_name` varchar(255) DEFAULT NULL,
  `source` varchar(255) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_kb_external` (`organization_id`,`external_id`),
  KEY `idx_kb_category` (`category_id`),
  KEY `idx_kb_org_workflow` (`organization_id`,`status`,`author_id`),
  KEY `fk_kb_author` (`author_id`),
  KEY `fk_kb_dynamic_type` (`content_type_id`),
  KEY `idx_kb_error` (`organization_id`,`error_code`),
  FULLTEXT KEY `ft_kb_content` (`title`,`body`),
  CONSTRAINT `fk_kb_author` FOREIGN KEY (`author_id`) REFERENCES `users` (`id`),
  CONSTRAINT `fk_kb_category` FOREIGN KEY (`category_id`) REFERENCES `categories` (`id`) ON DELETE SET NULL ON UPDATE RESTRICT,
  CONSTRAINT `fk_kb_dynamic_type` FOREIGN KEY (`content_type_id`) REFERENCES `content_types` (`id`),
  CONSTRAINT `fk_kb_org` FOREIGN KEY (`organization_id`) REFERENCES `organizations` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `live_support_messages` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `session_id` bigint unsigned NOT NULL,
  `sender` enum('REQUESTER','DISPATCHER','BOT','SYSTEM') COLLATE utf8mb4_unicode_ci NOT NULL,
  `body` varchar(2000) COLLATE utf8mb4_unicode_ci NOT NULL,
  `created_at` datetime(3) NOT NULL,
  `article_id` bigint unsigned DEFAULT NULL,
  `attachments` json DEFAULT NULL,
  `quick_replies` json DEFAULT NULL,
  `quick_reply_used` tinyint(1) NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`),
  KEY `idx_live_support_message` (`session_id`,`id`),
  CONSTRAINT `fk_live_support_message_session` FOREIGN KEY (`session_id`) REFERENCES `live_support_sessions` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `live_support_sessions` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` tinyint unsigned NOT NULL,
  `requester_id` bigint unsigned NOT NULL,
  `dispatcher_id` bigint unsigned DEFAULT NULL,
  `ticket_id` bigint unsigned DEFAULT NULL,
  `language` enum('vi','en') COLLATE utf8mb4_unicode_ci NOT NULL,
  `state` enum('BOT','WAITING','HUMAN','CLOSED','WAITING_AGENT') COLLATE utf8mb4_unicode_ci NOT NULL,
  `last_activity_at` datetime(3) NOT NULL,
  `created_at` datetime(3) NOT NULL,
  `closed_at` datetime(3) DEFAULT NULL,
  `close_reason` enum('IDLE','DISPATCHER','CONVERTED','BOT_RESOLVED','REQUESTER') COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `rating` tinyint unsigned DEFAULT NULL,
  `bot_misses` tinyint unsigned NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_live_support_ticket` (`ticket_id`),
  KEY `idx_live_support_expiry` (`state`,`last_activity_at`),
  KEY `idx_live_support_queue` (`organization_id`,`state`,`dispatcher_id`,`id`),
  KEY `idx_live_support_requester` (`requester_id`,`id`),
  KEY `fk_live_support_dispatcher` (`dispatcher_id`),
  CONSTRAINT `fk_live_support_dispatcher` FOREIGN KEY (`dispatcher_id`) REFERENCES `users` (`id`),
  CONSTRAINT `fk_live_support_org` FOREIGN KEY (`organization_id`) REFERENCES `organizations` (`id`),
  CONSTRAINT `fk_live_support_requester` FOREIGN KEY (`requester_id`) REFERENCES `users` (`id`),
  CONSTRAINT `fk_live_support_ticket` FOREIGN KEY (`ticket_id`) REFERENCES `tickets` (`id`) ON DELETE SET NULL,
  CONSTRAINT `chk_live_support_rating` CHECK ((`rating` between 1 and 5))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `notifications` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `user_id` bigint unsigned NOT NULL,
  `ticket_id` bigint unsigned DEFAULT NULL,
  `type` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL,
  `title` varchar(200) COLLATE utf8mb4_unicode_ci NOT NULL,
  `body` varchar(500) COLLATE utf8mb4_unicode_ci NOT NULL,
  `read_at` datetime(3) DEFAULT NULL,
  `created_at` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_notifications_user_read_created` (`user_id`,`read_at`,`created_at`,`id`),
  KEY `notifications_ticket_id_fkey` (`ticket_id`),
  CONSTRAINT `notifications_ticket_id_fkey` FOREIGN KEY (`ticket_id`) REFERENCES `tickets` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `notifications_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `organization_members` (
  `user_id` bigint unsigned NOT NULL,
  `organization_id` tinyint unsigned NOT NULL,
  `employee_code` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `department` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `position` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `role` enum('ADMIN','DISPATCHER','TECHNICIAN','USER') COLLATE utf8mb4_unicode_ci NOT NULL,
  `joined_at` datetime(3) NOT NULL,
  `unit_id` bigint unsigned DEFAULT NULL,
  `customer_tier` enum('STANDARD','PRIORITY') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'STANDARD',
  `access_role_id` bigint unsigned DEFAULT NULL,
  PRIMARY KEY (`user_id`),
  UNIQUE KEY `uq_members_employee_code` (`organization_id`,`employee_code`),
  KEY `idx_members_org_role` (`organization_id`,`role`),
  KEY `idx_members_unit` (`organization_id`,`unit_id`),
  KEY `idx_members_access_role` (`organization_id`,`access_role_id`),
  CONSTRAINT `fk_members_access_role` FOREIGN KEY (`organization_id`, `access_role_id`) REFERENCES `access_roles` (`organization_id`, `id`),
  CONSTRAINT `fk_members_organization` FOREIGN KEY (`organization_id`) REFERENCES `organizations` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_members_unit` FOREIGN KEY (`organization_id`, `unit_id`) REFERENCES `organization_units` (`organization_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_members_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `organization_units` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` tinyint unsigned NOT NULL,
  `parent_id` bigint unsigned DEFAULT NULL,
  `code` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `is_active` tinyint(1) NOT NULL DEFAULT '1',
  `deleted_at` datetime(3) DEFAULT NULL,
  `work_location` varchar(200) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `can_process_tickets` tinyint(1) NOT NULL DEFAULT '1',
  `scope_categories` json DEFAULT NULL,
  `updated_at` datetime(3) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_org_units_code` (`organization_id`,`code`),
  UNIQUE KEY `uq_org_units_id` (`organization_id`,`id`),
  KEY `idx_org_units_parent` (`organization_id`,`parent_id`),
  CONSTRAINT `fk_org_units_org` FOREIGN KEY (`organization_id`) REFERENCES `organizations` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_org_units_parent` FOREIGN KEY (`organization_id`, `parent_id`) REFERENCES `organization_units` (`organization_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `organizations` (
  `id` tinyint unsigned NOT NULL,
  `name` varchar(150) COLLATE utf8mb4_unicode_ci NOT NULL,
  `code` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL,
  `description` varchar(1000) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `created_at` datetime(3) NOT NULL,
  `employee_number_rule` json DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `code` (`code`),
  CONSTRAINT `chk_organizations_single_workspace` CHECK ((`id` = 1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `roles` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `code` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `roles_code_key` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `sla_settings` (
  `organization_id` tinyint unsigned NOT NULL,
  `policy` json NOT NULL,
  PRIMARY KEY (`organization_id`),
  CONSTRAINT `fk_sla_organization` FOREIGN KEY (`organization_id`) REFERENCES `organizations` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `task_items` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `title` varchar(160) COLLATE utf8mb4_unicode_ci NOT NULL,
  `description` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `status` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL,
  `due_date` date DEFAULT NULL,
  `assignee_id` bigint unsigned DEFAULT NULL,
  `created_by` bigint unsigned NOT NULL,
  `version` int unsigned NOT NULL DEFAULT '1',
  `priority` enum('LOW','MEDIUM','HIGH','URGENT') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'MEDIUM',
  `checklist` json DEFAULT NULL,
  `archived_at` datetime(3) DEFAULT NULL,
  `is_personal` tinyint(1) NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`),
  KEY `task_items_assignee_idx` (`assignee_id`),
  KEY `task_items_creator_idx` (`created_by`),
  CONSTRAINT `task_items_assignee_fk` FOREIGN KEY (`assignee_id`) REFERENCES `users` (`id`),
  CONSTRAINT `task_items_creator_fk` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `task_ticket_links` (
  `task_id` bigint unsigned NOT NULL,
  `ticket_id` bigint unsigned NOT NULL,
  PRIMARY KEY (`task_id`,`ticket_id`),
  KEY `idx_task_ticket_ticket` (`ticket_id`),
  CONSTRAINT `fk_task_ticket_task` FOREIGN KEY (`task_id`) REFERENCES `task_items` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_task_ticket_ticket` FOREIGN KEY (`ticket_id`) REFERENCES `tickets` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `team_chat_reads` (
  `organization_id` tinyint unsigned NOT NULL,
  `user_id` bigint unsigned NOT NULL,
  `kind` enum('direct','unit') NOT NULL,
  `target_id` bigint unsigned NOT NULL,
  `message_id` bigint unsigned NOT NULL,
  PRIMARY KEY (`organization_id`,`user_id`,`kind`,`target_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `team_messages` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` tinyint unsigned NOT NULL,
  `sender_id` bigint unsigned NOT NULL,
  `recipient_id` bigint unsigned DEFAULT NULL,
  `unit_id` bigint unsigned DEFAULT NULL,
  `body` varchar(2000) NOT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `attachments` json DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_team_unit` (`organization_id`,`unit_id`,`id`),
  KEY `idx_team_dm` (`organization_id`,`sender_id`,`recipient_id`,`id`),
  CONSTRAINT `chk_team_target` CHECK (((`recipient_id` is null) <> (`unit_id` is null)))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `technician_categories` (
  `user_id` bigint unsigned NOT NULL,
  `category_id` bigint unsigned NOT NULL,
  `created_at` datetime(3) NOT NULL,
  PRIMARY KEY (`user_id`,`category_id`),
  KEY `idx_technician_categories_category_user` (`category_id`,`user_id`),
  CONSTRAINT `technician_categories_category_id_fkey` FOREIGN KEY (`category_id`) REFERENCES `categories` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `technician_categories_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `ticket_attachments` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `ticket_id` bigint unsigned NOT NULL,
  `uploader_id` bigint unsigned NOT NULL,
  `original_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `storage_key` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `mime_type` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `size_bytes` bigint unsigned NOT NULL,
  `created_at` datetime(3) NOT NULL,
  `archived_at` datetime(3) DEFAULT NULL,
  `comment_id` bigint unsigned DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `ticket_attachments_storage_key_key` (`storage_key`),
  KEY `idx_ticket_attachments_ticket_created` (`ticket_id`,`created_at`,`id`),
  KEY `ticket_attachments_uploader_id_fkey` (`uploader_id`),
  KEY `idx_ticket_attachment_comment` (`comment_id`),
  CONSTRAINT `fk_ticket_attachment_comment` FOREIGN KEY (`comment_id`) REFERENCES `ticket_comments` (`id`) ON DELETE RESTRICT,
  CONSTRAINT `ticket_attachments_ticket_id_fkey` FOREIGN KEY (`ticket_id`) REFERENCES `tickets` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `ticket_attachments_uploader_id_fkey` FOREIGN KEY (`uploader_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `ticket_comments` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `ticket_id` bigint unsigned NOT NULL,
  `author_id` bigint unsigned NOT NULL,
  `body` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `created_at` datetime(3) NOT NULL,
  `is_internal` tinyint(1) NOT NULL DEFAULT '0',
  `is_system` tinyint(1) NOT NULL DEFAULT '0',
  `kind` enum('COMMENT','WORKLOG','RESOLUTION') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'COMMENT',
  PRIMARY KEY (`id`),
  KEY `idx_ticket_comments_ticket_created` (`ticket_id`,`created_at`,`id`),
  KEY `ticket_comments_author_id_fkey` (`author_id`),
  CONSTRAINT `ticket_comments_author_id_fkey` FOREIGN KEY (`author_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `ticket_comments_ticket_id_fkey` FOREIGN KEY (`ticket_id`) REFERENCES `tickets` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `ticket_events` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `ticket_id` bigint unsigned NOT NULL,
  `actor_id` bigint unsigned DEFAULT NULL,
  `event_type` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL,
  `old_value` json DEFAULT NULL,
  `new_value` json DEFAULT NULL,
  `note` text COLLATE utf8mb4_unicode_ci,
  `created_at` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_ticket_events_ticket_created` (`ticket_id`,`created_at`,`id`),
  KEY `ticket_events_actor_id_fkey` (`actor_id`),
  CONSTRAINT `ticket_events_actor_id_fkey` FOREIGN KEY (`actor_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `ticket_events_ticket_id_fkey` FOREIGN KEY (`ticket_id`) REFERENCES `tickets` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `ticket_number_rules` (
  `category_id` bigint unsigned NOT NULL,
  `prefix` varchar(12) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `next_number` int unsigned NOT NULL DEFAULT '1',
  `digits` tinyint unsigned NOT NULL DEFAULT '4',
  `suffix` varchar(12) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  PRIMARY KEY (`category_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `ticket_status_mail` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `ticket_id` bigint unsigned NOT NULL,
  `ticket_code` varchar(40) COLLATE utf8mb4_unicode_ci NOT NULL,
  `user_id` bigint unsigned NOT NULL,
  `ticket_status` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `attempts` smallint unsigned NOT NULL DEFAULT '0',
  `available_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `sent_at` datetime(3) DEFAULT NULL,
  `failed_at` datetime(3) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_ticket_status_mail_ready` (`sent_at`,`failed_at`,`available_at`,`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `tickets` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `requester_id` bigint unsigned NOT NULL,
  `assignee_id` bigint unsigned DEFAULT NULL,
  `category_id` bigint unsigned NOT NULL,
  `title` varchar(200) COLLATE utf8mb4_unicode_ci NOT NULL,
  `description` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `priority` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL,
  `status` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `version` int unsigned NOT NULL DEFAULT '1',
  `resolved_at` datetime(3) DEFAULT NULL,
  `closed_at` datetime(3) DEFAULT NULL,
  `archived_at` datetime(3) DEFAULT NULL,
  `created_at` datetime(3) NOT NULL,
  `updated_at` datetime(3) NOT NULL,
  `display_code` varchar(40) COLLATE utf8mb4_unicode_ci NOT NULL,
  `response_due_at` datetime(3) DEFAULT NULL,
  `resolution_due_at` datetime(3) DEFAULT NULL,
  `first_response_at` datetime(3) DEFAULT NULL,
  `response_warning_due_at` datetime(3) DEFAULT NULL,
  `resolution_warning_due_at` datetime(3) DEFAULT NULL,
  `assignment_warning_at` datetime(3) DEFAULT NULL,
  `sla_plan` json DEFAULT NULL,
  `sla_hold_at` datetime(3) DEFAULT NULL,
  `sla_hold_reason` varchar(24) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `sla_excluded_ms` bigint unsigned NOT NULL DEFAULT '0',
  `response_risk_at` datetime(3) DEFAULT NULL,
  `resolution_risk_at` datetime(3) DEFAULT NULL,
  `response_breached_due_at` datetime(3) DEFAULT NULL,
  `resolution_breached_due_at` datetime(3) DEFAULT NULL,
  `handling_unit_id` bigint unsigned DEFAULT NULL,
  `manual_routing` tinyint(1) NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_tickets_display_code` (`display_code`),
  KEY `idx_tickets_requester_created` (`requester_id`,`created_at`,`id`),
  KEY `idx_tickets_assignee_status_created` (`assignee_id`,`status`,`created_at`,`id`),
  KEY `idx_tickets_status_created` (`status`,`created_at`,`id`),
  KEY `idx_tickets_live_created` (`archived_at`,`created_at`,`id`),
  KEY `idx_tickets_category_created` (`category_id`,`created_at`,`id`),
  KEY `idx_tickets_response_due` (`response_due_at`),
  KEY `idx_tickets_resolution_due` (`resolution_due_at`),
  KEY `idx_ticket_handling_unit` (`handling_unit_id`,`status`,`assignee_id`),
  CONSTRAINT `fk_ticket_handling_unit` FOREIGN KEY (`handling_unit_id`) REFERENCES `organization_units` (`id`),
  CONSTRAINT `tickets_assignee_id_fkey` FOREIGN KEY (`assignee_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `tickets_category_id_fkey` FOREIGN KEY (`category_id`) REFERENCES `categories` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `tickets_requester_id_fkey` FOREIGN KEY (`requester_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `user_profiles` (
  `user_id` bigint unsigned NOT NULL,
  `details` json NOT NULL,
  `avatar` mediumblob,
  `avatar_mime` varchar(32) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  PRIMARY KEY (`user_id`),
  CONSTRAINT `user_profiles_user_fk` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `user_roles` (
  `user_id` bigint unsigned NOT NULL,
  `role_id` bigint unsigned NOT NULL,
  `created_at` datetime(3) NOT NULL,
  PRIMARY KEY (`user_id`,`role_id`),
  KEY `idx_user_roles_role_user` (`role_id`,`user_id`),
  CONSTRAINT `user_roles_role_id_fkey` FOREIGN KEY (`role_id`) REFERENCES `roles` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `user_roles_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `users` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `email` varchar(254) COLLATE utf8mb4_unicode_ci NOT NULL,
  `password_hash` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `full_name` varchar(150) COLLATE utf8mb4_unicode_ci NOT NULL,
  `phone` varchar(30) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `is_active` tinyint(1) NOT NULL DEFAULT '1',
  `created_at` datetime(3) NOT NULL,
  `updated_at` datetime(3) NOT NULL,
  `activation_token_hash` char(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `activation_expires_at` datetime(3) DEFAULT NULL,
  `username` varchar(32) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `password_reset_token_hash` char(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `password_reset_expires_at` datetime(3) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `users_email_key` (`email`),
  UNIQUE KEY `uq_users_activation_token_hash` (`activation_token_hash`),
  UNIQUE KEY `uq_users_username` (`username`),
  UNIQUE KEY `uq_users_password_reset_token_hash` (`password_reset_token_hash`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;

/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40014 SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;

CREATE VIEW faq_articles AS
SELECT id, organization_id, external_id, slug, error_code, title, category_id, tags, priority,
       body AS content, image_ref, author_id, author_name, source, status, visibility, archived_at
FROM knowledge_articles WHERE content_type='FAQ';

CREATE VIEW guide_articles AS
SELECT * FROM knowledge_articles WHERE content_type<>'FAQ';

INSERT INTO roles (code, name) VALUES
  ('USER','Người dùng nội bộ'),
  ('TECHNICIAN','Chuyên viên kỹ thuật'),
  ('ADMIN','Quản trị viên'),
  ('DISPATCHER','Điều phối viên hỗ trợ')
AS standard ON DUPLICATE KEY UPDATE name=standard.name;
INSERT INTO organizations (id,name,code,created_at) VALUES (1,'Trạm Hỗ Trợ','TRAM-MEO',UTC_TIMESTAMP(3));
INSERT INTO ticket_number_rules (category_id) VALUES (0);

ALTER TABLE users ADD theme_settings JSON NULL;
ALTER TABLE organization_members
  ADD reports_to BIGINT UNSIGNED NULL,
  ADD employment_started DATE NULL,
  ADD employment_status ENUM('EMPLOYED','PROBATION','LEFT') NOT NULL DEFAULT 'EMPLOYED',
  ADD CONSTRAINT fk_member_reports_to FOREIGN KEY (reports_to) REFERENCES users(id) ON DELETE SET NULL;

CREATE TABLE smtp_settings (
  organization_id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
  provider VARCHAR(20) NOT NULL,
  host VARCHAR(253) NOT NULL,
  port SMALLINT UNSIGNED NOT NULL,
  secure_type ENUM('NONE','TLS','STARTTLS') NOT NULL,
  username VARCHAR(254) NOT NULL,
  encrypted_password VARCHAR(2048) NOT NULL,
  from_email VARCHAR(254) NOT NULL,
  from_name VARCHAR(150) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  verified_at DATETIME(3) NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id)
);

CREATE TABLE email_notification_rules (
  organization_id TINYINT UNSIGNED NOT NULL,
  event_type VARCHAR(30) NOT NULL,
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  PRIMARY KEY (organization_id, event_type),
  FOREIGN KEY (organization_id) REFERENCES organizations(id)
);

CREATE TABLE email_logs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  organization_id TINYINT UNSIGNED NOT NULL,
  recipient VARCHAR(254) NOT NULL,
  event_type VARCHAR(30) NOT NULL,
  subject VARCHAR(255) NOT NULL,
  status ENUM('SENT','FAILED') NOT NULL,
  error_message VARCHAR(500) NULL,
  sent_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX ix_email_logs_org (organization_id,id),
  FOREIGN KEY (organization_id) REFERENCES organizations(id)
);

CREATE TABLE email_outbox (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  organization_id TINYINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  event_type VARCHAR(30) NOT NULL,
  fields JSON NOT NULL,
  attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  available_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX ix_email_outbox_ready (available_at,id),
  FOREIGN KEY (organization_id) REFERENCES organizations(id),
  FOREIGN KEY (user_id) REFERENCES users(id)
);

ALTER TABLE users ADD activation_sent_at DATETIME(3) NULL;

ALTER TABLE email_notification_rules
  ADD subject_template JSON NULL,
  ADD body_template JSON NULL;

INSERT INTO email_notification_rules (organization_id,event_type,subject_template,body_template)
SELECT id,'ACTIVATION',JSON_OBJECT('vi', 'Kích hoạt tài khoản Trạm Hỗ Trợ', 'en', 'Activate your Support Station account'),
       JSON_OBJECT('vi', 'Chào {name},

Thiết lập mật khẩu và kích hoạt tài khoản tại:
{url}

Liên kết dùng một lần trong 24 giờ.', 'en', 'Hi {name},

Set your password and activate your account at:
{url}

This single-use link expires in 24 hours.')
FROM organizations ON DUPLICATE KEY UPDATE subject_template=VALUES(subject_template),body_template=VALUES(body_template);

INSERT INTO email_notification_rules (organization_id,event_type,subject_template,body_template)
SELECT id,'PASSWORD',JSON_OBJECT('vi', 'Thông báo mật khẩu Trạm Hỗ Trợ', 'en', 'Support Station password notification'),
       JSON_OBJECT('vi', '{message}
{url}', 'en', '{message}
{url}')
FROM organizations ON DUPLICATE KEY UPDATE subject_template=VALUES(subject_template),body_template=VALUES(body_template);

INSERT INTO email_notification_rules (organization_id,event_type,subject_template,body_template)
SELECT id,'TICKET_ASSIGNMENT',JSON_OBJECT('vi', 'Phiếu hỗ trợ được giao: {title}', 'en', 'Support ticket assigned: {title}'),
       JSON_OBJECT('vi', 'Bạn được giao hoặc chuyển tuyến phiếu này:
{title}

{url}', 'en', 'A ticket was assigned or routed to you:
{title}

{url}')
FROM organizations ON DUPLICATE KEY UPDATE subject_template=VALUES(subject_template),body_template=VALUES(body_template);

INSERT INTO email_notification_rules (organization_id,event_type,subject_template,body_template)
SELECT id,'TICKET_UPDATE',JSON_OBJECT('vi', 'Cập nhật phiếu {code}: {title}', 'en', 'Ticket {code} updated: {title}'),
       JSON_OBJECT('vi', 'Phiếu {code} có cập nhật hoặc cần xác nhận hoàn thành.
Trạng thái: {status}
{url}', 'en', 'Ticket {code} has an update or is waiting for your confirmation.
Status: {status}
{url}')
FROM organizations ON DUPLICATE KEY UPDATE subject_template=VALUES(subject_template),body_template=VALUES(body_template);

INSERT INTO email_notification_rules (organization_id,event_type,subject_template,body_template)
SELECT id,'TASK_SLA',JSON_OBJECT('vi', 'Công việc cần chú ý: {title}', 'en', 'Work requires your attention: {title}'),
       JSON_OBJECT('vi', 'Bạn có nhiệm vụ mới hoặc phiếu sắp đến hạn.
{title}

{url}', 'en', 'You have a new assignment or a ticket is approaching its deadline.
{title}

{url}')
FROM organizations ON DUPLICATE KEY UPDATE subject_template=VALUES(subject_template),body_template=VALUES(body_template);

ALTER TABLE knowledge_articles ADD published_at DATETIME(3) NULL;
UPDATE knowledge_articles SET published_at=updated_at WHERE status='PUBLISHED';

CREATE OR REPLACE VIEW guide_articles AS
SELECT a.*, a.body AS content, a.short_summary AS summary, a.featured AS is_pinned
FROM knowledge_articles a WHERE a.content_type<>'FAQ';
