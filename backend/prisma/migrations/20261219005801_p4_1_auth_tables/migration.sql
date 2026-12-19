-- CreateEnum
CREATE TYPE "delivery_status" AS ENUM ('in_transport', 'delivered', 'cancelled');

-- CreateEnum
CREATE TYPE "valuation_status" AS ENUM ('provisional', 'final');

-- CreateEnum
CREATE TYPE "document_origin" AS ENUM ('uploaded', 'generated');

-- CreateEnum
CREATE TYPE "auth_challenge_purpose" AS ENUM ('email_verification', 'password_reset');

-- CreateTable
CREATE TABLE "delivery" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "workspace_id" UUID NOT NULL,
    "created_by_user_id" UUID,
    "campaign_id" UUID NOT NULL,
    "destination_name" TEXT NOT NULL,
    "delivered_at" TIMESTAMPTZ(3),
    "cancelled_at" TIMESTAMPTZ(3),
    "cancelled_by_user_id" UUID,
    "cancellation_reason" TEXT,
    "delivery_status" "delivery_status" NOT NULL DEFAULT 'in_transport',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revision" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "delivery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "transport_record" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "workspace_id" UUID NOT NULL,
    "created_by_user_id" UUID,
    "delivery_id" UUID NOT NULL,
    "driver_worker_id" UUID NOT NULL,
    "vehicle_reference" TEXT NOT NULL,
    "departure_at" TIMESTAMPTZ(3),
    "transport_document_reference" TEXT,
    "declared_origin_property_id" UUID,
    "declared_origin_parcel_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revision" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "transport_record_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "olive_batch" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "workspace_id" UUID NOT NULL,
    "created_by_user_id" UUID,
    "delivery_id" UUID NOT NULL,
    "property_id" UUID NOT NULL,
    "parcel_id" UUID,
    "collection_origin" TEXT NOT NULL,
    "known_weight_kg" DECIMAL(24,10),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revision" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "olive_batch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "weighing_ticket" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "workspace_id" UUID NOT NULL,
    "created_by_user_id" UUID,
    "delivery_id" UUID NOT NULL,
    "assigned_weight_kg" DECIMAL(24,10) NOT NULL,
    "reported_weights" JSONB,
    "source_metadata" JSONB,
    "source_date" DATE,
    "reported_duration_seconds" INTEGER,
    "weighing_started_at" TIMESTAMPTZ(3),
    "weighing_ended_at" TIMESTAMPTZ(3),
    "excess_time_value" DECIMAL(24,10),
    "excess_time_unit" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revision" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "weighing_ticket_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ticket_adjustment" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "workspace_id" UUID NOT NULL,
    "created_by_user_id" UUID,
    "ticket_id" UUID NOT NULL,
    "adjustment_type" TEXT NOT NULL,
    "reported_value" DECIMAL(24,10) NOT NULL,
    "unit" TEXT NOT NULL,
    "application_status" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revision" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "ticket_adjustment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "yield_analysis" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "workspace_id" UUID NOT NULL,
    "created_by_user_id" UUID,
    "delivery_id" UUID NOT NULL,
    "yield_percentage" DECIMAL(24,10) NOT NULL,
    "analysis_date" DATE,
    "source_metadata" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revision" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "yield_analysis_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ticket_valuation" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "workspace_id" UUID NOT NULL,
    "created_by_user_id" UUID,
    "ticket_id" UUID NOT NULL,
    "amount" DECIMAL(20,2) NOT NULL,
    "currency" TEXT NOT NULL,
    "valuation_status" "valuation_status" NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revision" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "ticket_valuation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "workspace_id" UUID NOT NULL,
    "created_by_user_id" UUID,
    "worker_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "document_category" TEXT NOT NULL,
    "form_type" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revision" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "document_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_version" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "workspace_id" UUID NOT NULL,
    "created_by_user_id" UUID,
    "document_id" UUID NOT NULL,
    "worker_id" UUID NOT NULL,
    "version_number" INTEGER NOT NULL,
    "source_file_id" UUID NOT NULL,
    "origin_kind" "document_origin" NOT NULL,
    "template_id" UUID,
    "template_revision" INTEGER,
    "input_snapshot" JSONB,
    "is_withdrawn" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revision" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "document_version_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "worker_signature" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "workspace_id" UUID NOT NULL,
    "worker_id" UUID NOT NULL,
    "version_id" UUID NOT NULL,
    "initiated_by_user_id" UUID NOT NULL,
    "signature_file_id" UUID NOT NULL,
    "client_signed_at" TIMESTAMPTZ(3) NOT NULL,
    "capture_timezone" TEXT NOT NULL,
    "server_accepted_at" TIMESTAMPTZ(3) NOT NULL,
    "form_response" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revision" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "worker_signature_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stored_file" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "workspace_id" UUID NOT NULL,
    "created_by_user_id" UUID,
    "storage_key" TEXT NOT NULL,
    "original_filename" TEXT NOT NULL,
    "media_type" TEXT NOT NULL,
    "byte_size" INTEGER NOT NULL,
    "content_hash" TEXT,
    "available_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revision" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "stored_file_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "source_attachment" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "workspace_id" UUID NOT NULL,
    "created_by_user_id" UUID,
    "stored_file_id" UUID NOT NULL,
    "ticket_id" UUID,
    "analysis_id" UUID,
    "valuation_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revision" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "source_attachment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_template" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "workspace_id" UUID NOT NULL,
    "created_by_user_id" UUID,
    "name" TEXT NOT NULL,
    "document_category" TEXT NOT NULL,
    "template_file_id" UUID NOT NULL,
    "field_schema" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revision" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "document_template_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_rendition" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "workspace_id" UUID NOT NULL,
    "version_id" UUID NOT NULL,
    "worker_id" UUID NOT NULL,
    "stored_file_id" UUID NOT NULL,
    "generated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revision" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "document_rendition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_credential" (
    "user_id" UUID NOT NULL,
    "password_hash" TEXT NOT NULL,
    "password_updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_credential_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "auth_session" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "device_label" TEXT,
    "last_validated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "offline_expires_at" TIMESTAMPTZ(3) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auth_session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_challenge" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "purpose" "auth_challenge_purpose" NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "consumed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auth_challenge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "manager_invitation_token" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "workspace_id" UUID NOT NULL,
    "invitation_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "manager_invitation_token_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "delivery_campaign_idx" ON "delivery"("workspace_id", "campaign_id");

-- CreateIndex
CREATE UNIQUE INDEX "delivery_workspace_id_key" ON "delivery"("workspace_id", "id");

-- CreateIndex
CREATE INDEX "transport_record_area_idx" ON "transport_record"("workspace_id", "declared_origin_property_id", "declared_origin_parcel_id");

-- CreateIndex
CREATE UNIQUE INDEX "transport_record_workspace_id_key" ON "transport_record"("workspace_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "transport_record_delivery_key" ON "transport_record"("workspace_id", "delivery_id");

-- CreateIndex
CREATE INDEX "olive_batch_area_idx" ON "olive_batch"("workspace_id", "property_id", "parcel_id");

-- CreateIndex
CREATE INDEX "olive_batch_delivery_idx" ON "olive_batch"("workspace_id", "delivery_id");

-- CreateIndex
CREATE UNIQUE INDEX "olive_batch_workspace_id_key" ON "olive_batch"("workspace_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "weighing_ticket_workspace_id_key" ON "weighing_ticket"("workspace_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "weighing_ticket_delivery_key" ON "weighing_ticket"("workspace_id", "delivery_id");

-- CreateIndex
CREATE INDEX "ticket_adjustment_ticket_idx" ON "ticket_adjustment"("workspace_id", "ticket_id");

-- CreateIndex
CREATE UNIQUE INDEX "ticket_adjustment_workspace_id_key" ON "ticket_adjustment"("workspace_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "yield_analysis_workspace_id_key" ON "yield_analysis"("workspace_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "yield_analysis_delivery_key" ON "yield_analysis"("workspace_id", "delivery_id");

-- CreateIndex
CREATE UNIQUE INDEX "ticket_valuation_workspace_id_key" ON "ticket_valuation"("workspace_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ticket_valuation_ticket_key" ON "ticket_valuation"("workspace_id", "ticket_id");

-- CreateIndex
CREATE UNIQUE INDEX "document_workspace_id_key" ON "document"("workspace_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "document_worker_identity_key" ON "document"("workspace_id", "worker_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "document_version_workspace_id_key" ON "document_version"("workspace_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "document_version_document_key" ON "document_version"("workspace_id", "document_id");

-- CreateIndex
CREATE UNIQUE INDEX "document_version_document_worker_key" ON "document_version"("workspace_id", "worker_id", "document_id");

-- CreateIndex
CREATE UNIQUE INDEX "document_version_worker_identity_key" ON "document_version"("workspace_id", "worker_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "worker_signature_workspace_id_key" ON "worker_signature"("workspace_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "worker_signature_worker_version_key" ON "worker_signature"("workspace_id", "worker_id", "version_id");

-- CreateIndex
CREATE UNIQUE INDEX "stored_file_workspace_id_key" ON "stored_file"("workspace_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "stored_file_storage_key_key" ON "stored_file"("storage_key");

-- CreateIndex
CREATE INDEX "source_attachment_ticket_idx" ON "source_attachment"("workspace_id", "ticket_id");

-- CreateIndex
CREATE INDEX "source_attachment_analysis_idx" ON "source_attachment"("workspace_id", "analysis_id");

-- CreateIndex
CREATE INDEX "source_attachment_valuation_idx" ON "source_attachment"("workspace_id", "valuation_id");

-- CreateIndex
CREATE UNIQUE INDEX "source_attachment_workspace_id_key" ON "source_attachment"("workspace_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "document_template_workspace_id_key" ON "document_template"("workspace_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "document_rendition_workspace_id_key" ON "document_rendition"("workspace_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "document_rendition_worker_version_key" ON "document_rendition"("workspace_id", "worker_id", "version_id");

-- CreateIndex
CREATE UNIQUE INDEX "auth_session_token_hash_key" ON "auth_session"("token_hash");

-- CreateIndex
CREATE INDEX "auth_session_user_idx" ON "auth_session"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "auth_challenge_token_hash_key" ON "auth_challenge"("token_hash");

-- CreateIndex
CREATE INDEX "auth_challenge_user_purpose_idx" ON "auth_challenge"("user_id", "purpose");

-- CreateIndex
CREATE UNIQUE INDEX "manager_invitation_token_hash_key" ON "manager_invitation_token"("token_hash");

-- CreateIndex
CREATE UNIQUE INDEX "manager_invitation_token_invitation_key" ON "manager_invitation_token"("workspace_id", "invitation_id");

-- AddForeignKey
ALTER TABLE "delivery" ADD CONSTRAINT "delivery_workspace_fk" FOREIGN KEY ("workspace_id") REFERENCES "workspace"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "delivery" ADD CONSTRAINT "delivery_created_by_user_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "app_user"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "delivery" ADD CONSTRAINT "delivery_campaign_fk" FOREIGN KEY ("workspace_id", "campaign_id") REFERENCES "harvest_campaign"("workspace_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "delivery" ADD CONSTRAINT "delivery_cancelled_by_user_fk" FOREIGN KEY ("cancelled_by_user_id") REFERENCES "app_user"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "transport_record" ADD CONSTRAINT "transport_record_workspace_fk" FOREIGN KEY ("workspace_id") REFERENCES "workspace"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "transport_record" ADD CONSTRAINT "transport_record_created_by_user_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "app_user"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "transport_record" ADD CONSTRAINT "transport_record_delivery_fk" FOREIGN KEY ("workspace_id", "delivery_id") REFERENCES "delivery"("workspace_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "transport_record" ADD CONSTRAINT "transport_record_driver_worker_fk" FOREIGN KEY ("workspace_id", "driver_worker_id") REFERENCES "worker"("workspace_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "transport_record" ADD CONSTRAINT "transport_record_declared_origin_property_fk" FOREIGN KEY ("workspace_id", "declared_origin_property_id") REFERENCES "property"("workspace_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "transport_record" ADD CONSTRAINT "transport_record_declared_origin_parcel_fk" FOREIGN KEY ("workspace_id", "declared_origin_property_id", "declared_origin_parcel_id") REFERENCES "parcel"("workspace_id", "property_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "olive_batch" ADD CONSTRAINT "olive_batch_workspace_fk" FOREIGN KEY ("workspace_id") REFERENCES "workspace"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "olive_batch" ADD CONSTRAINT "olive_batch_created_by_user_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "app_user"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "olive_batch" ADD CONSTRAINT "olive_batch_delivery_fk" FOREIGN KEY ("workspace_id", "delivery_id") REFERENCES "delivery"("workspace_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "olive_batch" ADD CONSTRAINT "olive_batch_property_fk" FOREIGN KEY ("workspace_id", "property_id") REFERENCES "property"("workspace_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "olive_batch" ADD CONSTRAINT "olive_batch_parcel_fk" FOREIGN KEY ("workspace_id", "property_id", "parcel_id") REFERENCES "parcel"("workspace_id", "property_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "weighing_ticket" ADD CONSTRAINT "weighing_ticket_workspace_fk" FOREIGN KEY ("workspace_id") REFERENCES "workspace"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "weighing_ticket" ADD CONSTRAINT "weighing_ticket_created_by_user_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "app_user"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "weighing_ticket" ADD CONSTRAINT "weighing_ticket_delivery_fk" FOREIGN KEY ("workspace_id", "delivery_id") REFERENCES "delivery"("workspace_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ticket_adjustment" ADD CONSTRAINT "ticket_adjustment_workspace_fk" FOREIGN KEY ("workspace_id") REFERENCES "workspace"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ticket_adjustment" ADD CONSTRAINT "ticket_adjustment_created_by_user_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "app_user"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ticket_adjustment" ADD CONSTRAINT "ticket_adjustment_ticket_fk" FOREIGN KEY ("workspace_id", "ticket_id") REFERENCES "weighing_ticket"("workspace_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "yield_analysis" ADD CONSTRAINT "yield_analysis_workspace_fk" FOREIGN KEY ("workspace_id") REFERENCES "workspace"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "yield_analysis" ADD CONSTRAINT "yield_analysis_created_by_user_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "app_user"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "yield_analysis" ADD CONSTRAINT "yield_analysis_delivery_fk" FOREIGN KEY ("workspace_id", "delivery_id") REFERENCES "delivery"("workspace_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ticket_valuation" ADD CONSTRAINT "ticket_valuation_workspace_fk" FOREIGN KEY ("workspace_id") REFERENCES "workspace"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ticket_valuation" ADD CONSTRAINT "ticket_valuation_created_by_user_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "app_user"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ticket_valuation" ADD CONSTRAINT "ticket_valuation_ticket_fk" FOREIGN KEY ("workspace_id", "ticket_id") REFERENCES "weighing_ticket"("workspace_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "document" ADD CONSTRAINT "document_workspace_fk" FOREIGN KEY ("workspace_id") REFERENCES "workspace"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "document" ADD CONSTRAINT "document_created_by_user_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "app_user"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "document" ADD CONSTRAINT "document_worker_fk" FOREIGN KEY ("workspace_id", "worker_id") REFERENCES "worker"("workspace_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "document_version" ADD CONSTRAINT "document_version_workspace_fk" FOREIGN KEY ("workspace_id") REFERENCES "workspace"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "document_version" ADD CONSTRAINT "document_version_created_by_user_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "app_user"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "document_version" ADD CONSTRAINT "document_version_document_fk" FOREIGN KEY ("workspace_id", "worker_id", "document_id") REFERENCES "document"("workspace_id", "worker_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "document_version" ADD CONSTRAINT "document_version_source_file_fk" FOREIGN KEY ("workspace_id", "source_file_id") REFERENCES "stored_file"("workspace_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "document_version" ADD CONSTRAINT "document_version_template_fk" FOREIGN KEY ("workspace_id", "template_id") REFERENCES "document_template"("workspace_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "worker_signature" ADD CONSTRAINT "worker_signature_workspace_fk" FOREIGN KEY ("workspace_id") REFERENCES "workspace"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "worker_signature" ADD CONSTRAINT "worker_signature_version_fk" FOREIGN KEY ("workspace_id", "worker_id", "version_id") REFERENCES "document_version"("workspace_id", "worker_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "worker_signature" ADD CONSTRAINT "worker_signature_initiated_by_user_fk" FOREIGN KEY ("initiated_by_user_id") REFERENCES "app_user"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "worker_signature" ADD CONSTRAINT "worker_signature_signature_file_fk" FOREIGN KEY ("workspace_id", "signature_file_id") REFERENCES "stored_file"("workspace_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "stored_file" ADD CONSTRAINT "stored_file_workspace_fk" FOREIGN KEY ("workspace_id") REFERENCES "workspace"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "stored_file" ADD CONSTRAINT "stored_file_created_by_user_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "app_user"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "source_attachment" ADD CONSTRAINT "source_attachment_workspace_fk" FOREIGN KEY ("workspace_id") REFERENCES "workspace"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "source_attachment" ADD CONSTRAINT "source_attachment_created_by_user_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "app_user"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "source_attachment" ADD CONSTRAINT "source_attachment_stored_file_fk" FOREIGN KEY ("workspace_id", "stored_file_id") REFERENCES "stored_file"("workspace_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "source_attachment" ADD CONSTRAINT "source_attachment_ticket_fk" FOREIGN KEY ("workspace_id", "ticket_id") REFERENCES "weighing_ticket"("workspace_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "source_attachment" ADD CONSTRAINT "source_attachment_analysis_fk" FOREIGN KEY ("workspace_id", "analysis_id") REFERENCES "yield_analysis"("workspace_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "source_attachment" ADD CONSTRAINT "source_attachment_valuation_fk" FOREIGN KEY ("workspace_id", "valuation_id") REFERENCES "ticket_valuation"("workspace_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "document_template" ADD CONSTRAINT "document_template_workspace_fk" FOREIGN KEY ("workspace_id") REFERENCES "workspace"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "document_template" ADD CONSTRAINT "document_template_created_by_user_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "app_user"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "document_template" ADD CONSTRAINT "document_template_template_file_fk" FOREIGN KEY ("workspace_id", "template_file_id") REFERENCES "stored_file"("workspace_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "document_rendition" ADD CONSTRAINT "document_rendition_workspace_fk" FOREIGN KEY ("workspace_id") REFERENCES "workspace"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "document_rendition" ADD CONSTRAINT "document_rendition_signature_fk" FOREIGN KEY ("workspace_id", "worker_id", "version_id") REFERENCES "worker_signature"("workspace_id", "worker_id", "version_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "document_rendition" ADD CONSTRAINT "document_rendition_stored_file_fk" FOREIGN KEY ("workspace_id", "stored_file_id") REFERENCES "stored_file"("workspace_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "user_credential" ADD CONSTRAINT "user_credential_user_fk" FOREIGN KEY ("user_id") REFERENCES "app_user"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "auth_session" ADD CONSTRAINT "auth_session_user_fk" FOREIGN KEY ("user_id") REFERENCES "app_user"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "auth_challenge" ADD CONSTRAINT "auth_challenge_user_fk" FOREIGN KEY ("user_id") REFERENCES "app_user"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "manager_invitation_token" ADD CONSTRAINT "manager_invitation_token_fk" FOREIGN KEY ("workspace_id", "invitation_id") REFERENCES "manager_invitation"("workspace_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
