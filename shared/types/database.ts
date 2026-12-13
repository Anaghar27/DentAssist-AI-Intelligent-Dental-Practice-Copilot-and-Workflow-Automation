
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {

  "public": {
          Tables: {
            "ai_runs": {
                  Row: {
                    "article_id": string | null,"created_at": string,"error_code": string | null,"id": string,"input_tokens": number | null,"latency_ms": number | null,"model_id": string,"output_tokens": number | null,"prompt_version": string,"provider": string,"requested_by": string,"schema_version": string | null,"status": string,"task_type": string,"workflow_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "article_id"?: string | null,"created_at"?: string,"error_code"?: string | null,"id"?: string,"input_tokens"?: number | null,"latency_ms"?: number | null,"model_id": string,"output_tokens"?: number | null,"prompt_version": string,"provider": string,"requested_by": string,"schema_version"?: string | null,"status": string,"task_type": string,"workflow_id"?: string | null
                  }
                  Update: {
                    "article_id"?: string | null,"created_at"?: string,"error_code"?: string | null,"id"?: string,"input_tokens"?: number | null,"latency_ms"?: number | null,"model_id"?: string,"output_tokens"?: number | null,"prompt_version"?: string,"provider"?: string,"requested_by"?: string,"schema_version"?: string | null,"status"?: string,"task_type"?: string,"workflow_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "ai_runs_article_id_fkey"
      columns: ["article_id"]
isOneToOne: false
      referencedRelation: "education_articles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ai_runs_requested_by_fkey"
      columns: ["requested_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ai_runs_workflow_id_fkey"
      columns: ["workflow_id"]
isOneToOne: false
      referencedRelation: "workflows"
      referencedColumns: ["id"]
    }
                  ]
                },"audit_logs": {
                  Row: {
                    "action": string,"actor_id": string | null,"created_at": string,"id": string,"metadata": NonNullable<Json>,"new_version": number | null,"previous_version": number | null,"resource_id": string,"resource_type": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"created_at"?: string,"id"?: string,"metadata"?: NonNullable<Json>,"new_version"?: number | null,"previous_version"?: number | null,"resource_id": string,"resource_type": string
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"created_at"?: string,"id"?: string,"metadata"?: NonNullable<Json>,"new_version"?: number | null,"previous_version"?: number | null,"resource_id"?: string,"resource_type"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "audit_logs_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"clinical_notes": {
                  Row: {
                    "created_at": string,"generated_note": NonNullable<Json>,"id": string,"reviewed_note": Json | null,"source_evidence": NonNullable<Json>,"updated_at": string,"validation_warnings": NonNullable<Json>,"workflow_id": string,"workflow_type": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"generated_note": NonNullable<Json>,"id"?: string,"reviewed_note"?: Json | null,"source_evidence"?: NonNullable<Json>,"updated_at"?: string,"validation_warnings"?: NonNullable<Json>,"workflow_id": string,"workflow_type"?: never
                  }
                  Update: {
                    "created_at"?: string,"generated_note"?: NonNullable<Json>,"id"?: string,"reviewed_note"?: Json | null,"source_evidence"?: NonNullable<Json>,"updated_at"?: string,"validation_warnings"?: NonNullable<Json>,"workflow_id"?: string,"workflow_type"?: never
                  }
                  Relationships: [
                    {
      foreignKeyName: "clinical_notes_workflow_fk"
      columns: ["workflow_id","workflow_type"]
isOneToOne: false
      referencedRelation: "workflows"
      referencedColumns: ["id","workflow_type"]
    }
                  ]
                },"documents": {
                  Row: {
                    "checksum": string,"created_at": string,"document_type": string,"id": string,"mime_type": string,"object_key": string,"object_version": string | null,"original_filename": string,"patient_id": string,"size_bytes": number,"storage_mode": string | null,"upload_status": string,"uploaded_by": string,"verified_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "checksum": string,"created_at"?: string,"document_type": string,"id"?: string,"mime_type": string,"object_key": string,"object_version"?: string | null,"original_filename": string,"patient_id": string,"size_bytes": number,"storage_mode"?: string | null,"upload_status"?: string,"uploaded_by": string,"verified_at"?: string | null
                  }
                  Update: {
                    "checksum"?: string,"created_at"?: string,"document_type"?: string,"id"?: string,"mime_type"?: string,"object_key"?: string,"object_version"?: string | null,"original_filename"?: string,"patient_id"?: string,"size_bytes"?: number,"storage_mode"?: string | null,"upload_status"?: string,"uploaded_by"?: string,"verified_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "documents_patient_id_fkey"
      columns: ["patient_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "documents_uploaded_by_fkey"
      columns: ["uploaded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"education_articles": {
                  Row: {
                    "category": string,"created_at": string,"created_by": string,"draft_key": string | null,"generated_content": NonNullable<Json>,"id": string,"published_at": string | null,"published_by": string | null,"published_content": Json | null,"published_version": number | null,"reviewed_by": string | null,"reviewed_content": Json | null,"slug": string,"source_references": NonNullable<Json>,"status": string,"title": string,"updated_at": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "category": string,"created_at"?: string,"created_by": string,"draft_key"?: string | null,"generated_content": NonNullable<Json>,"id"?: string,"published_at"?: string | null,"published_by"?: string | null,"published_content"?: Json | null,"published_version"?: number | null,"reviewed_by"?: string | null,"reviewed_content"?: Json | null,"slug": string,"source_references"?: NonNullable<Json>,"status"?: string,"title": string,"updated_at"?: string,"version"?: number
                  }
                  Update: {
                    "category"?: string,"created_at"?: string,"created_by"?: string,"draft_key"?: string | null,"generated_content"?: NonNullable<Json>,"id"?: string,"published_at"?: string | null,"published_by"?: string | null,"published_content"?: Json | null,"published_version"?: number | null,"reviewed_by"?: string | null,"reviewed_content"?: Json | null,"slug"?: string,"source_references"?: NonNullable<Json>,"status"?: string,"title"?: string,"updated_at"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "education_articles_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "education_articles_published_by_fkey"
      columns: ["published_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "education_articles_reviewed_by_fkey"
      columns: ["reviewed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"insurance_records": {
                  Row: {
                    "created_at": string,"extracted_data": NonNullable<Json>,"field_evidence": NonNullable<Json>,"id": string,"reviewed_data": Json | null,"updated_at": string,"validation_warnings": NonNullable<Json>,"workflow_id": string,"workflow_type": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"extracted_data": NonNullable<Json>,"field_evidence"?: NonNullable<Json>,"id"?: string,"reviewed_data"?: Json | null,"updated_at"?: string,"validation_warnings"?: NonNullable<Json>,"workflow_id": string,"workflow_type"?: never
                  }
                  Update: {
                    "created_at"?: string,"extracted_data"?: NonNullable<Json>,"field_evidence"?: NonNullable<Json>,"id"?: string,"reviewed_data"?: Json | null,"updated_at"?: string,"validation_warnings"?: NonNullable<Json>,"workflow_id"?: string,"workflow_type"?: never
                  }
                  Relationships: [
                    {
      foreignKeyName: "insurance_records_workflow_fk"
      columns: ["workflow_id","workflow_type"]
isOneToOne: false
      referencedRelation: "workflows"
      referencedColumns: ["id","workflow_type"]
    }
                  ]
                },"knowledge_chunks": {
                  Row: {
                    "checksum": string,"chunk_index": number,"content": string,"created_at": string,"embedding": string | null,"embedding_model": string | null,"id": string,"section_title": string | null,"source_id": string,"token_count": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "checksum": string,"chunk_index": number,"content": string,"created_at"?: string,"embedding"?: string | null,"embedding_model"?: string | null,"id"?: string,"section_title"?: string | null,"source_id": string,"token_count"?: number | null
                  }
                  Update: {
                    "checksum"?: string,"chunk_index"?: number,"content"?: string,"created_at"?: string,"embedding"?: string | null,"embedding_model"?: string | null,"id"?: string,"section_title"?: string | null,"source_id"?: string,"token_count"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "knowledge_chunks_source_id_fkey"
      columns: ["source_id"]
isOneToOne: false
      referencedRelation: "knowledge_sources"
      referencedColumns: ["id"]
    }
                  ]
                },"knowledge_sources": {
                  Row: {
                    "audience": string,"category": string | null,"content_hash": string,"created_at": string,"embedding_space": string | null,"id": string,"is_active": boolean,"language": string | null,"license_notes": string,"logical_key": string | null,"publisher": string,"retired_at": string | null,"retrieved_at": string,"reuse_basis": string | null,"revision_digest": string | null,"source_key": string,"source_revision": number | null,"source_url": string,"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "audience": string,"category"?: string | null,"content_hash": string,"created_at"?: string,"embedding_space"?: string | null,"id"?: string,"is_active"?: boolean,"language"?: string | null,"license_notes": string,"logical_key"?: string | null,"publisher": string,"retired_at"?: string | null,"retrieved_at": string,"reuse_basis"?: string | null,"revision_digest"?: string | null,"source_key": string,"source_revision"?: number | null,"source_url": string,"title": string
                  }
                  Update: {
                    "audience"?: string,"category"?: string | null,"content_hash"?: string,"created_at"?: string,"embedding_space"?: string | null,"id"?: string,"is_active"?: boolean,"language"?: string | null,"license_notes"?: string,"logical_key"?: string | null,"publisher"?: string,"retired_at"?: string | null,"retrieved_at"?: string,"reuse_basis"?: string | null,"revision_digest"?: string | null,"source_key"?: string,"source_revision"?: number | null,"source_url"?: string,"title"?: string
                  }
                  Relationships: [

                  ]
                },"patients": {
                  Row: {
                    "age_group": string | null,"created_at": string,"created_by": string,"display_name": string,"id": string,"is_synthetic": boolean,"patient_code": string
                  }
                  ComputedFields: never
                  Insert: {
                    "age_group"?: string | null,"created_at"?: string,"created_by": string,"display_name": string,"id"?: string,"is_synthetic"?: boolean,"patient_code": string
                  }
                  Update: {
                    "age_group"?: string | null,"created_at"?: string,"created_by"?: string,"display_name"?: string,"id"?: string,"is_synthetic"?: boolean,"patient_code"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "patients_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "created_at": string,"full_name": string,"id": string,"is_active": boolean,"role": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"full_name": string,"id": string,"is_active"?: boolean,"role": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"full_name"?: string,"id"?: string,"is_active"?: boolean,"role"?: string,"updated_at"?: string
                  }
                  Relationships: [

                  ]
                },"reviews": {
                  Row: {
                    "comment": string | null,"correction_reason": string | null,"created_at": string,"decision": string | null,"edit_intent": string | null,"id": string,"previous_version": number,"resulting_version": number,"reviewed_snapshot": NonNullable<Json>,"reviewer_id": string,"workflow_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "comment"?: string | null,"correction_reason"?: string | null,"created_at"?: string,"decision"?: string | null,"edit_intent"?: string | null,"id"?: string,"previous_version": number,"resulting_version": number,"reviewed_snapshot": NonNullable<Json>,"reviewer_id": string,"workflow_id": string
                  }
                  Update: {
                    "comment"?: string | null,"correction_reason"?: string | null,"created_at"?: string,"decision"?: string | null,"edit_intent"?: string | null,"id"?: string,"previous_version"?: number,"resulting_version"?: number,"reviewed_snapshot"?: NonNullable<Json>,"reviewer_id"?: string,"workflow_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "reviews_reviewer_id_fkey"
      columns: ["reviewer_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reviews_workflow_id_fkey"
      columns: ["workflow_id"]
isOneToOne: false
      referencedRelation: "workflows"
      referencedColumns: ["id"]
    }
                  ]
                },"workflows": {
                  Row: {
                    "attempt_count": number,"completed_at": string | null,"created_at": string,"created_by": string,"document_id": string,"document_type": string,"error_code": string | null,"id": string,"idempotency_key": string,"patient_id": string,"request_hash": string,"started_at": string | null,"status": string,"updated_at": string,"version": number,"workflow_type": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempt_count"?: number,"completed_at"?: string | null,"created_at"?: string,"created_by": string,"document_id": string,"document_type"?: never,"error_code"?: string | null,"id"?: string,"idempotency_key": string,"patient_id": string,"request_hash": string,"started_at"?: string | null,"status"?: string,"updated_at"?: string,"version"?: number,"workflow_type": string
                  }
                  Update: {
                    "attempt_count"?: number,"completed_at"?: string | null,"created_at"?: string,"created_by"?: string,"document_id"?: string,"document_type"?: never,"error_code"?: string | null,"id"?: string,"idempotency_key"?: string,"patient_id"?: string,"request_hash"?: string,"started_at"?: string | null,"status"?: string,"updated_at"?: string,"version"?: number,"workflow_type"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "workflows_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "workflows_document_fk"
      columns: ["document_id","patient_id","document_type"]
isOneToOne: false
      referencedRelation: "documents"
      referencedColumns: ["id","patient_id","document_type"]
    },{
      foreignKeyName: "workflows_patient_id_fkey"
      columns: ["patient_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "education_drafts":
{ Args: { "article_id": string,"page_offset": number }; Returns: Json
                           },
"education_public":
{ Args: { "article_category": string,"article_slug": string,"page_offset": number,"search_text": string }; Returns: Json
                           },
"education_request_replay":
{ Args: { "request_key": string,"topic": string }; Returns: string
                           },
"list_knowledge_sources":
{ Args: { "page_offset": number }; Returns: Json
                           },
"match_knowledge":
{ Args: { "public_only": boolean,"query_vector": string,"result_limit": number,"space": string }; Returns: {
              "audience": string,"chunk_id": string,"content": string,"publisher": string,"retrieved_at": string,"section": string,"similarity": number,"source_id": string,"source_key": string,"source_revision": number,"source_url": string,"title": string
            }[]
                           },
"mutate_education":
{ Args: { "expected_version": number,"operation": string,"payload": Json,"reason": string,"target_id": string }; Returns: number
                           },
"mutate_review":
{ Args: { "category": string,"request": Json,"result_id": string }; Returns: Json
                           },
"review_dashboard_stats":
{ Args: Record<PropertyKey, never>; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {

          }
        }
} as const
