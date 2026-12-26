# Supabase generated TypeScript schema snapshot

Generated read-only from the connected production project's `public` schema on 2026-12-26. This is schema metadata, not production row data. Use as a comparison reference only; do not wire the Cloudflare app to this snapshot as a substitute for D1 types.

```ts
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.15"
  }
  public: {
    Tables: {
      accounting_capture_metadata: {
        Row: {
          id: boolean
          started_at: string
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          started_at?: string
        }
        Update: {
          id?: boolean
          started_at?: string
        }
        Relationships: []
      }
      accounting_operations: {
        Row: {
          action: string
          actor: string
          created_at: string
          id: string
          payload: NonNullable<Json>
          result: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          action: string
          actor: string
          created_at?: string
          id: string
          payload: NonNullable<Json>
          result: NonNullable<Json>
        }
        Update: {
          action?: string
          actor?: string
          created_at?: string
          id?: string
          payload?: NonNullable<Json>
          result?: NonNullable<Json>
        }
        Relationships: []
      }
      activity_logs: {
        Row: {
          action: string
          created_at: string
          description: string | null
          id: string
          request_id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          description?: string | null
          id?: string
          request_id: string
          user_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          description?: string | null
          id?: string
          request_id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "activity_logs_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "insurance_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_profiles: {
        Row: {
          created_at: string
          full_name: string
          is_active: boolean
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          full_name: string
          is_active?: boolean
          role: string
          user_id: string
        }
        Update: {
          created_at?: string
          full_name?: string
          is_active?: boolean
          role?: string
          user_id?: string
        }
        Relationships: []
      }
      api_rate_limits: {
        Row: {
          identifier_hash: string
          namespace: string
          request_count: number
          updated_at: string
          window_started_at: string
        }
        ComputedFields: never
        Insert: {
          identifier_hash: string
          namespace: string
          request_count?: number
          updated_at?: string
          window_started_at?: string
        }
        Update: {
          identifier_hash?: string
          namespace?: string
          request_count?: number
          updated_at?: string
          window_started_at?: string
        }
        Relationships: []
      }
      bank_settings: {
        Row: {
          bank_name: string
          beneficiary: string
          created_at: string
          iban: string
          id: number
          is_active: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          bank_name: string
          beneficiary: string
          created_at?: string
          iban: string
          id?: number
          is_active?: boolean
          updated_at?: string
        }
        Update: {
          bank_name?: string
          beneficiary?: string
          created_at?: string
          iban?: string
          id?: number
          is_active?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      bank_settings_history: {
        Row: {
          actor_id: string
          changed_at: string
          id: string
          snapshot: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          changed_at?: string
          id?: string
          snapshot: NonNullable<Json>
        }
        Update: {
          actor_id?: string
          changed_at?: string
          id?: string
          snapshot?: NonNullable<Json>
        }
        Relationships: []
      }
      cancelled_archive_files: {
        Row: {
          archive_id: string
          bucket_id: string
          storage_path: string
        }
        ComputedFields: never
        Insert: {
          archive_id: string
          bucket_id: string
          storage_path: string
        }
        Update: {
          archive_id?: string
          bucket_id?: string
          storage_path?: string
        }
        Relationships: [
          {
            foreignKeyName: "cancelled_archive_files_archive_id_fkey"
            columns: ["archive_id"]
            isOneToOne: false
            referencedRelation: "cancelled_request_archives"
            referencedColumns: ["id"]
          },
        ]
      }
      cancelled_archive_queue: {
        Row: {
          attempts: number
          last_error: string | null
          leased_at: string | null
          queued_at: string
          request_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          last_error?: string | null
          leased_at?: string | null
          queued_at?: string
          request_id: string
        }
        Update: {
          attempts?: number
          last_error?: string | null
          leased_at?: string | null
          queued_at?: string
          request_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cancelled_archive_queue_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: true
            referencedRelation: "insurance_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      cancelled_archive_tokens: {
        Row: {
          expires_at: string
          token_hash: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          expires_at: string
          token_hash: string
          used_at?: string | null
        }
        Update: {
          expires_at?: string
          token_hash?: string
          used_at?: string | null
        }
        Relationships: []
      }
      cancelled_request_archives: {
        Row: {
          archived_at: string
          has_financial: boolean
          id: string
          request_code: string
          sha256: string
          storage_path: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string
          has_financial: boolean
          id: string
          request_code: string
          sha256: string
          storage_path: string
        }
        Update: {
          archived_at?: string
          has_financial?: boolean
          id?: string
          request_code?: string
          sha256?: string
          storage_path?: string
        }
        Relationships: []
      }
      client_notes: {
        Row: {
          client_id: string
          content: string
          created_at: string
          id: string
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          client_id: string
          content: string
          created_at?: string
          id?: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          client_id?: string
          content?: string
          created_at?: string
          id?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "client_notes_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      client_refunds: {
        Row: {
          amount: number
          created_at: string
          created_by: string
          id: string
          payment_id: string
          payment_method: string
          proof_path: string | null
          reason: string
          reference: string
          refund_date: string
          request_id: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          created_by: string
          id: string
          payment_id: string
          payment_method: string
          proof_path?: string | null
          reason: string
          reference: string
          refund_date: string
          request_id: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string
          id?: string
          payment_id?: string
          payment_method?: string
          proof_path?: string | null
          reason?: string
          reference?: string
          refund_date?: string
          request_id?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "client_refunds_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_refunds_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "insurance_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      clients: {
        Row: {
          apartment_number: string | null
          birth_date: string
          building_number: string
          created_at: string
          district_id: number | null
          father_name: string
          first_name: string
          gender: string
          id: string
          last_name: string
          nationality: string
          neighborhood_id: number | null
          province_id: number | null
          street: string
          whatsapp_country_code: string
          whatsapp_number: string
        }
        ComputedFields: never
        Insert: {
          apartment_number?: string | null
          birth_date: string
          building_number: string
          created_at?: string
          district_id?: number | null
          father_name: string
          first_name: string
          gender: string
          id?: string
          last_name: string
          nationality: string
          neighborhood_id?: number | null
          province_id?: number | null
          street: string
          whatsapp_country_code: string
          whatsapp_number: string
        }
        Update: {
          apartment_number?: string | null
          birth_date?: string
          building_number?: string
          created_at?: string
          district_id?: number | null
          father_name?: string
          first_name?: string
          gender?: string
          id?: string
          last_name?: string
          nationality?: string
          neighborhood_id?: number | null
          province_id?: number | null
          street?: string
          whatsapp_country_code?: string
          whatsapp_number?: string
        }
        Relationships: [
          {
            foreignKeyName: "clients_district_id_fkey"
            columns: ["district_id"]
            isOneToOne: false
            referencedRelation: "districts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clients_neighborhood_id_fkey"
            columns: ["neighborhood_id"]
            isOneToOne: false
            referencedRelation: "neighborhoods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clients_province_id_fkey"
            columns: ["province_id"]
            isOneToOne: false
            referencedRelation: "provinces"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_settings: {
        Row: {
          created_at: string
          id: number
          is_active: boolean
          updated_at: string
          whatsapp_country_code: string
          whatsapp_number: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: number
          is_active?: boolean
          updated_at?: string
          whatsapp_country_code?: string
          whatsapp_number: string
        }
        Update: {
          created_at?: string
          id?: number
          is_active?: boolean
          updated_at?: string
          whatsapp_country_code?: string
          whatsapp_number?: string
        }
        Relationships: []
      }
      districts: {
        Row: {
          created_at: string
          external_id: number | null
          id: number
          name: string
          province_id: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          external_id?: number | null
          id?: number
          name: string
          province_id: number
        }
        Update: {
          created_at?: string
          external_id?: number | null
          id?: number
          name?: string
          province_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "districts_province_id_fkey"
            columns: ["province_id"]
            isOneToOne: false
            referencedRelation: "provinces"
            referencedColumns: ["id"]
          },
        ]
      }
      document_preparations: {
        Row: {
          created_at: string
          expires_at: string
          leased_at: string | null
          request_id: string | null
          source_path: string | null
          state: string
          storage_path: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at?: string
          leased_at?: string | null
          request_id?: string | null
          source_path?: string | null
          state?: string
          storage_path: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          leased_at?: string | null
          request_id?: string | null
          source_path?: string | null
          state?: string
          storage_path?: string
        }
        Relationships: []
      }
      if_document_copy_cleanup_log: {
        Row: {
          bytes: number
          logged_at: string
          outcome: string
          request_id: string
          storage_path: string
        }
        ComputedFields: never
        Insert: {
          bytes: number
          logged_at?: string
          outcome: string
          request_id: string
          storage_path: string
        }
        Update: {
          bytes?: number
          logged_at?: string
          outcome?: string
          request_id?: string
          storage_path?: string
        }
        Relationships: []
      }
      if_document_copy_cleanup_tokens: {
        Row: {
          expires_at: string
          finished_at: string | null
          result: Json | null
          token_hash: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          expires_at: string
          finished_at?: string | null
          result?: Json | null
          token_hash: string
          used_at?: string | null
        }
        Update: {
          expires_at?: string
          finished_at?: string | null
          result?: Json | null
          token_hash?: string
          used_at?: string | null
        }
        Relationships: []
      }
      insurance_companies: {
        Row: {
          business_code: string | null
          created_at: string
          id: string
          is_active: boolean
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          business_code?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          updated_at?: string
        }
        Update: {
          business_code?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      insurance_company_deposits: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          deposit_date: string
          id: string
          insurance_company_id: string
          note: string | null
          payment_method: string | null
          reference: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          deposit_date?: string
          id?: string
          insurance_company_id: string
          note?: string | null
          payment_method?: string | null
          reference?: string | null
          updated_at?: string
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          deposit_date?: string
          id?: string
          insurance_company_id?: string
          note?: string | null
          payment_method?: string | null
          reference?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "insurance_company_deposits_insurance_company_id_fkey"
            columns: ["insurance_company_id"]
            isOneToOne: false
            referencedRelation: "insurance_companies"
            referencedColumns: ["id"]
          },
        ]
      }
      insurance_company_withdrawals: {
        Row: {
          amount: number
          cancelled_at: string | null
          cancelled_by: string | null
          created_at: string
          created_by: string
          id: string
          insurance_company_id: string
          reason: string
          reference: string | null
          withdrawal_date: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          cancelled_at?: string | null
          cancelled_by?: string | null
          created_at?: string
          created_by: string
          id?: string
          insurance_company_id: string
          reason: string
          reference?: string | null
          withdrawal_date: string
        }
        Update: {
          amount?: number
          cancelled_at?: string | null
          cancelled_by?: string | null
          created_at?: string
          created_by?: string
          id?: string
          insurance_company_id?: string
          reason?: string
          reference?: string | null
          withdrawal_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "insurance_company_withdrawals_insurance_company_id_fkey"
            columns: ["insurance_company_id"]
            isOneToOne: false
            referencedRelation: "insurance_companies"
            referencedColumns: ["id"]
          },
        ]
      }
      insurance_cost_rate_history: {
        Row: {
          changed_at: string
          changed_by: string | null
          duration_years: number
          effective_from: string
          id: string
          insurance_company_id: string
          insurance_cost_rate_id: string
          is_active: boolean
          max_age: number
          min_age: number
          real_cost: number
        }
        ComputedFields: never
        Insert: {
          changed_at?: string
          changed_by?: string | null
          duration_years: number
          effective_from: string
          id?: string
          insurance_company_id: string
          insurance_cost_rate_id: string
          is_active: boolean
          max_age: number
          min_age: number
          real_cost: number
        }
        Update: {
          changed_at?: string
          changed_by?: string | null
          duration_years?: number
          effective_from?: string
          id?: string
          insurance_company_id?: string
          insurance_cost_rate_id?: string
          is_active?: boolean
          max_age?: number
          min_age?: number
          real_cost?: number
        }
        Relationships: [
          {
            foreignKeyName: "insurance_cost_rate_history_insurance_company_id_fkey"
            columns: ["insurance_company_id"]
            isOneToOne: false
            referencedRelation: "insurance_companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "insurance_cost_rate_history_insurance_cost_rate_id_fkey"
            columns: ["insurance_cost_rate_id"]
            isOneToOne: false
            referencedRelation: "insurance_cost_rates"
            referencedColumns: ["id"]
          },
        ]
      }
      insurance_cost_rates: {
        Row: {
          created_at: string
          duration_years: number
          effective_from: string
          id: string
          insurance_company_id: string
          is_active: boolean
          max_age: number
          min_age: number
          real_cost: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          duration_years: number
          effective_from?: string
          id?: string
          insurance_company_id: string
          is_active?: boolean
          max_age: number
          min_age: number
          real_cost: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          duration_years?: number
          effective_from?: string
          id?: string
          insurance_company_id?: string
          is_active?: boolean
          max_age?: number
          min_age?: number
          real_cost?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "insurance_cost_rates_insurance_company_id_fkey"
            columns: ["insurance_company_id"]
            isOneToOne: false
            referencedRelation: "insurance_companies"
            referencedColumns: ["id"]
          },
        ]
      }
      insurance_nationality_rates: {
        Row: {
          effective_from: string
          id: string
          insurance_company_id: string
          max_age: number
          min_age: number
          nationality: string
          one_year_cost: number
          one_year_price: number
          two_year_cost: number
          two_year_price: number
        }
        ComputedFields: never
        Insert: {
          effective_from: string
          id?: string
          insurance_company_id: string
          max_age: number
          min_age: number
          nationality: string
          one_year_cost: number
          one_year_price: number
          two_year_cost: number
          two_year_price: number
        }
        Update: {
          effective_from?: string
          id?: string
          insurance_company_id?: string
          max_age?: number
          min_age?: number
          nationality?: string
          one_year_cost?: number
          one_year_price?: number
          two_year_cost?: number
          two_year_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "insurance_nationality_rates_insurance_company_id_fkey"
            columns: ["insurance_company_id"]
            isOneToOne: false
            referencedRelation: "insurance_companies"
            referencedColumns: ["id"]
          },
        ]
      }
      insurance_policies: {
        Row: {
          created_at: string
          expiration_date: string | null
          id: string
          issue_date: string | null
          policy_number: string | null
          policy_year: number
          request_id: string
          storage_path: string
          uploaded_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expiration_date?: string | null
          id?: string
          issue_date?: string | null
          policy_number?: string | null
          policy_year: number
          request_id: string
          storage_path: string
          uploaded_at?: string | null
        }
        Update: {
          created_at?: string
          expiration_date?: string | null
          id?: string
          issue_date?: string | null
          policy_number?: string | null
          policy_year?: number
          request_id?: string
          storage_path?: string
          uploaded_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "insurance_policies_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "insurance_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      insurance_price_ranges: {
        Row: {
          created_at: string
          id: number
          is_active: boolean
          maximum_age: number
          minimum_age: number
          one_year_price: number
          two_year_price: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: number
          is_active?: boolean
          maximum_age: number
          minimum_age: number
          one_year_price: number
          two_year_price: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: number
          is_active?: boolean
          maximum_age?: number
          minimum_age?: number
          one_year_price?: number
          two_year_price?: number
          updated_at?: string
        }
        Relationships: []
      }
      insurance_prices: {
        Row: {
          active: boolean
          created_at: string
          duration_years: number
          id: number
          maximum_age: number
          minimum_age: number
          price: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          duration_years: number
          id?: number
          maximum_age: number
          minimum_age: number
          price: number
        }
        Update: {
          active?: boolean
          created_at?: string
          duration_years?: number
          id?: number
          maximum_age?: number
          minimum_age?: number
          price?: number
        }
        Relationships: []
      }
      insurance_renewals: {
        Row: {
          client_id: string
          contacted_at: string | null
          created_at: string
          id: string
          reminder_15_sent_at: string | null
          reminder_30_sent_at: string | null
          reminder_7_sent_at: string | null
          renewed_request_id: string | null
          request_id: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          contacted_at?: string | null
          created_at?: string
          id?: string
          reminder_15_sent_at?: string | null
          reminder_30_sent_at?: string | null
          reminder_7_sent_at?: string | null
          renewed_request_id?: string | null
          request_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          client_id?: string
          contacted_at?: string | null
          created_at?: string
          id?: string
          reminder_15_sent_at?: string | null
          reminder_30_sent_at?: string | null
          reminder_7_sent_at?: string | null
          renewed_request_id?: string | null
          request_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "insurance_renewals_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "insurance_renewals_renewed_request_id_fkey"
            columns: ["renewed_request_id"]
            isOneToOne: false
            referencedRelation: "insurance_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "insurance_renewals_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: true
            referencedRelation: "insurance_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      insurance_requests: {
        Row: {
          actual_insurance_cost: number | null
          assigned_agent_id: string | null
          assigned_at: string | null
          calculated_age: number
          calculated_price: number
          client_id: string
          client_snapshot: Json | null
          created_at: string
          has_kimlik: boolean
          id: string
          insurance_company_id: string | null
          insurance_company_selected_at: string | null
          insurance_company_selected_by: string | null
          insurance_cost_rate_id: string | null
          insurance_duration_years: number
          insurance_start_date: string | null
          kimlik_expiration_date: string | null
          kimlik_number: string | null
          nationality_rate_id: string | null
          partner_id: string | null
          passport_number: string
          policy_end_date: string | null
          policy_start_date: string | null
          preferred_language: string
          quote_nationality: string | null
          request_code: string
          source: string
          status: string
          submission_fingerprint: string | null
          updated_at: string
          whatsapp_notified_at: string | null
          insurer_request_snapshot: Json | null
        }
        ComputedFields: "insurer_request_snapshot"
        Insert: {
          actual_insurance_cost?: number | null
          assigned_agent_id?: string | null
          assigned_at?: string | null
          calculated_age: number
          calculated_price: number
          client_id: string
          client_snapshot?: Json | null
          created_at?: string
          has_kimlik?: boolean
          id?: string
          insurance_company_id?: string | null
          insurance_company_selected_at?: string | null
          insurance_company_selected_by?: string | null
          insurance_cost_rate_id?: string | null
          insurance_duration_years: number
          insurance_start_date?: string | null
          kimlik_expiration_date?: string | null
          kimlik_number?: string | null
          nationality_rate_id?: string | null
          partner_id?: string | null
          passport_number: string
          policy_end_date?: string | null
          policy_start_date?: string | null
          preferred_language?: string
          quote_nationality?: string | null
          request_code: string
          source?: string
          status?: string
          submission_fingerprint?: string | null
          updated_at?: string
          whatsapp_notified_at?: string | null
        }
        Update: {
          actual_insurance_cost?: number | null
          assigned_agent_id?: string | null
          assigned_at?: string | null
          calculated_age?: number
          calculated_price?: number
          client_id?: string
          client_snapshot?: Json | null
          created_at?: string
          has_kimlik?: boolean
          id?: string
          insurance_company_id?: string | null
          insurance_company_selected_at?: string | null
          insurance_company_selected_by?: string | null
          insurance_cost_rate_id?: string | null
          insurance_duration_years?: number
          insurance_start_date?: string | null
          kimlik_expiration_date?: string | null
          kimlik_number?: string | null
          nationality_rate_id?: string | null
          partner_id?: string | null
          passport_number?: string
          policy_end_date?: string | null
          policy_start_date?: string | null
          preferred_language?: string
          quote_nationality?: string | null
          request_code?: string
          source?: string
          status?: string
          submission_fingerprint?: string | null
          updated_at?: string
          whatsapp_notified_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "insurance_requests_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "insurance_requests_insurance_company_id_fkey"
            columns: ["insurance_company_id"]
            isOneToOne: false
            referencedRelation: "insurance_companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "insurance_requests_insurance_cost_rate_id_fkey"
            columns: ["insurance_cost_rate_id"]
            isOneToOne: false
            referencedRelation: "insurance_cost_rates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "insurance_requests_nationality_rate_id_fkey"
            columns: ["nationality_rate_id"]
            isOneToOne: false
            referencedRelation: "insurance_nationality_rates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "insurance_requests_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "partners"
            referencedColumns: ["id"]
          },
        ]
      }
      insurer_request_events: {
        Row: {
          captured_at: string
          event_type: string
          id: number
          request_id: string
          snapshot: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          captured_at?: string
          event_type: string
          id?: never
          request_id: string
          snapshot: NonNullable<Json>
        }
        Update: {
          captured_at?: string
          event_type?: string
          id?: never
          request_id?: string
          snapshot?: NonNullable<Json>
        }
        Relationships: []
      }
      neighborhoods: {
        Row: {
          created_at: string
          district_id: number
          external_id: number | null
          id: number
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          district_id: number
          external_id?: number | null
          id?: number
          name: string
        }
        Update: {
          created_at?: string
          district_id?: number
          external_id?: number | null
          id?: number
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "neighborhoods_district_id_fkey"
            columns: ["district_id"]
            isOneToOne: false
            referencedRelation: "districts"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_outbox: {
        Row: {
          attempts: number
          available_at: string
          created_at: string
          delivery_error: string | null
          delivery_status: string | null
          delivery_updated_at: string | null
          event_key: string
          id: string
          last_error: string | null
          lease_token: string | null
          leased_at: string | null
          payload: NonNullable<Json>
          provider_message_id: string | null
          request_id: string | null
          sent_at: string | null
          status: string
          template: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          available_at?: string
          created_at?: string
          delivery_error?: string | null
          delivery_status?: string | null
          delivery_updated_at?: string | null
          event_key: string
          id?: string
          last_error?: string | null
          lease_token?: string | null
          leased_at?: string | null
          payload: NonNullable<Json>
          provider_message_id?: string | null
          request_id?: string | null
          sent_at?: string | null
          status?: string
          template: string
        }
        Update: {
          attempts?: number
          available_at?: string
          created_at?: string
          delivery_error?: string | null
          delivery_status?: string | null
          delivery_updated_at?: string | null
          event_key?: string
          id?: string
          last_error?: string | null
          lease_token?: string | null
          leased_at?: string | null
          payload?: NonNullable<Json>
          provider_message_id?: string | null
          request_id?: string | null
          sent_at?: string | null
          status?: string
          template?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_outbox_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "insurance_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      partner_price_ranges: {
        Row: {
          created_at: string
          id: number
          is_active: boolean
          maximum_age: number
          minimum_age: number
          one_year_price: number
          partner_id: string
          two_year_price: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: number
          is_active?: boolean
          maximum_age: number
          minimum_age: number
          one_year_price: number
          partner_id: string
          two_year_price: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: number
          is_active?: boolean
          maximum_age?: number
          minimum_age?: number
          one_year_price?: number
          partner_id?: string
          two_year_price?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "partner_price_ranges_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "partners"
            referencedColumns: ["id"]
          },
        ]
      }
      partner_request_drafts: {
        Row: {
          expires_at: string
          partner_id: string
          payload: NonNullable<Json>
          updated_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          expires_at?: string
          partner_id: string
          payload: NonNullable<Json>
          updated_at?: string
          version?: number
        }
        Update: {
          expires_at?: string
          partner_id?: string
          payload?: NonNullable<Json>
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "partner_request_drafts_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: true
            referencedRelation: "partners"
            referencedColumns: ["id"]
          },
        ]
      }
      partner_submission_operations: {
        Row: {
          actor_id: string
          created_at: string
          partner_id: string
          payload: NonNullable<Json>
          result: NonNullable<Json>
          submission_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          created_at?: string
          partner_id: string
          payload: NonNullable<Json>
          result: NonNullable<Json>
          submission_id: string
        }
        Update: {
          actor_id?: string
          created_at?: string
          partner_id?: string
          payload?: NonNullable<Json>
          result?: NonNullable<Json>
          submission_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "partner_submission_operations_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "partners"
            referencedColumns: ["id"]
          },
        ]
      }
      partners: {
        Row: {
          auth_user_id: string | null
          code: string
          company_name: string
          created_at: string
          email: string
          id: string
          is_active: boolean
          manager_name: string
          preferred_language: string
          updated_at: string
          whatsapp_country_code: string
          whatsapp_number: string
        }
        ComputedFields: never
        Insert: {
          auth_user_id?: string | null
          code: string
          company_name: string
          created_at?: string
          email: string
          id?: string
          is_active?: boolean
          manager_name: string
          preferred_language?: string
          updated_at?: string
          whatsapp_country_code: string
          whatsapp_number: string
        }
        Update: {
          auth_user_id?: string | null
          code?: string
          company_name?: string
          created_at?: string
          email?: string
          id?: string
          is_active?: boolean
          manager_name?: string
          preferred_language?: string
          updated_at?: string
          whatsapp_country_code?: string
          whatsapp_number?: string
        }
        Relationships: []
      }
      payment_decision_operations: {
        Row: {
          actor: string
          created_at: string
          id: string
          payload: NonNullable<Json>
          payment_id: string
          request_id: string
          result: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          actor: string
          created_at?: string
          id: string
          payload: NonNullable<Json>
          payment_id: string
          request_id: string
          result: NonNullable<Json>
        }
        Update: {
          actor?: string
          created_at?: string
          id?: string
          payload?: NonNullable<Json>
          payment_id?: string
          request_id?: string
          result?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "payment_decision_operations_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_decision_operations_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "insurance_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_reminders: {
        Row: {
          created_at: string
          finished_at: string | null
          provider_message_id: string | null
          request_id: string
          status: string
          token: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          finished_at?: string | null
          provider_message_id?: string | null
          request_id: string
          status?: string
          token?: string
        }
        Update: {
          created_at?: string
          finished_at?: string | null
          provider_message_id?: string | null
          request_id?: string
          status?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_reminders_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: true
            referencedRelation: "insurance_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      payments: {
        Row: {
          created_at: string
          expected_amount: number
          id: string
          payment_method: string
          rejection_reason: string | null
          request_id: string
          status: string
          submitted_at: string | null
          verified_at: string | null
          verified_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expected_amount: number
          id?: string
          payment_method: string
          rejection_reason?: string | null
          request_id: string
          status?: string
          submitted_at?: string | null
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          created_at?: string
          expected_amount?: number
          id?: string
          payment_method?: string
          rejection_reason?: string | null
          request_id?: string
          status?: string
          submitted_at?: string | null
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payments_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: true
            referencedRelation: "insurance_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      provinces: {
        Row: {
          created_at: string
          external_id: number | null
          id: number
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          external_id?: number | null
          id?: number
          name: string
        }
        Update: {
          created_at?: string
          external_id?: number | null
          id?: number
          name?: string
        }
        Relationships: []
      }
      request_notes: {
        Row: {
          content: string
          created_at: string
          id: string
          request_id: string
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          id?: string
          request_id: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          request_id?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "request_notes_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "insurance_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      uploaded_documents: {
        Row: {
          document_type: string
          file_size: number | null
          id: string
          mime_type: string
          original_file_name: string
          request_id: string
          storage_path: string
          uploaded_at: string
        }
        ComputedFields: never
        Insert: {
          document_type: string
          file_size?: number | null
          id?: string
          mime_type: string
          original_file_name: string
          request_id: string
          storage_path: string
          uploaded_at?: string
        }
        Update: {
          document_type?: string
          file_size?: number | null
          id?: string
          mime_type?: string
          original_file_name?: string
          request_id?: string
          storage_path?: string
          uploaded_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "uploaded_documents_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "insurance_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      workflow_operations: {
        Row: {
          actor_id: string | null
          created_at: string
          operation_key: string
          payload: NonNullable<Json>
          request_id: string
          result: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          created_at?: string
          operation_key: string
          payload: NonNullable<Json>
          request_id: string
          result: NonNullable<Json>
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          operation_key?: string
          payload?: NonNullable<Json>
          request_id?: string
          result?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "workflow_operations_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "insurance_requests"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      accounting_state_at: { Args: { p_day: string }; Returns: Json }
      accounting_write: {
        Args: { p_action: string; p_actor: string; p_payload: Json }
        Returns: Json
      }
      accounting_write_base: {
        Args: { p_action: string; p_actor: string; p_payload: Json }
        Returns: Json
      }
      admin_normalize_search: { Args: { p_text: string }; Returns: string }
      admin_requests_page: {
        Args: {
          p_actor: string
          p_filters: Json
          p_page?: number
          p_search_mode?: boolean
        }
        Returns: Json
      }
      adopt_insurance_policies: {
        Args: {
          p_actor_id: string
          p_end: string
          p_expected_updated_at: string
          p_operation_key: string
          p_policies: Json
          p_request_id: string
          p_start: string
        }
        Returns: Json
      }
      all_partner_price_snapshot: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      assign_request: {
        Args: {
          p_actor: string
          p_agent: string
          p_client_name: string
          p_email: string
          p_expected_agent: string
          p_name: string
          p_request: string
        }
        Returns: Json
      }
      cancelled_request_snapshot: { Args: { p_id: string }; Returns: Json }
      claim_cancelled_archives: {
        Args: Record<PropertyKey, never>
        Returns: {
          attempts: number
          last_error: string | null
          leased_at: string | null
          queued_at: string
          request_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "cancelled_archive_queue"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_document_cleanup: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          expires_at: string
          leased_at: string | null
          request_id: string | null
          source_path: string | null
          state: string
          storage_path: string
        }[]
        SetofOptions: {
          from: "*"
          to: "document_preparations"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_notifications: {
        Args: { p_limit?: number }
        Returns: {
          attempts: number
          available_at: string
          created_at: string
          delivery_error: string | null
          delivery_status: string | null
          delivery_updated_at: string | null
          event_key: string
          id: string
          last_error: string | null
          lease_token: string | null
          leased_at: string | null
          payload: NonNullable<Json>
          provider_message_id: string | null
          request_id: string | null
          sent_at: string | null
          status: string
          template: string
        }[]
        SetofOptions: {
          from: "*"
          to: "notification_outbox"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_payment_reminders: {
        Args: { p_since: string }
        Returns: {
          request_id: string
          token: string
        }[]
      }
      claim_policy_notification: {
        Args: {
          p_actor_id: string
          p_operation_id: string
          p_request_id: string
        }
        Returns: Json
      }
      consume_api_rate_limit: {
        Args: {
          p_identifier_hash: string
          p_limit: number
          p_namespace: string
          p_window_seconds: number
        }
        Returns: {
          allowed: boolean
          remaining: number
          retry_after_seconds: number
        }[]
      }
      consume_cancelled_archive_token: {
        Args: { p_token: string }
        Returns: boolean
      }
      create_direct_request: {
        Args: {
          p_client: Json
          p_documents: Json
          p_existing_client_id: string
          p_request: Json
          p_request_id: string
        }
        Returns: Json
      }
      create_direct_request_before_period_dedup: {
        Args: {
          p_client: Json
          p_documents: Json
          p_existing_client_id: string
          p_request: Json
          p_request_id: string
        }
        Returns: Json
      }
      create_nationality_grid: {
        Args: {
          p_actor: string
          p_bands: Json
          p_company: string
          p_effective: string
          p_expected_latest: string
        }
        Returns: Json
      }
      create_partner_request: {
        Args: {
          p_actor_id: string
          p_client: Json
          p_documents: Json
          p_existing_client_id: string
          p_partner_id: string
          p_payload: Json
          p_request: Json
          p_submission_id: string
        }
        Returns: Json
      }
      create_partner_request_before_period_dedup: {
        Args: {
          p_actor_id: string
          p_client: Json
          p_documents: Json
          p_existing_client_id: string
          p_partner_id: string
          p_payload: Json
          p_request: Json
          p_submission_id: string
        }
        Returns: Json
      }
      decide_payment: {
        Args: {
          p_action: string
          p_actor: string
          p_operation_id: string
          p_payment_id: string
          p_reason: string
          p_request_id: string
          p_submitted_at: string
        }
        Returns: Json
      }
      direct_request_fingerprint: {
        Args: { p_client: Json; p_request: Json }
        Returns: string
      }
      dispatch_cancelled_archives: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      finalize_cancelled_archive: {
        Args: {
          p_id: string
          p_path: string
          p_sha256: string
          p_snapshot: Json
        }
        Returns: boolean
      }
      find_same_insurance_request: {
        Args: { p_request: Json }
        Returns: string
      }
      finish_document_cleanup: {
        Args: { p_paths: string[] }
        Returns: undefined
      }
      finish_notification: {
        Args: {
          p_error?: string
          p_id: string
          p_retry?: boolean
          p_token: string
        }
        Returns: boolean
      }
      finish_notification_result: {
        Args: {
          p_error: string
          p_id: string
          p_provider_id: string
          p_token: string
        }
        Returns: boolean
      }
      if_document_copy_auth: { Args: { p_token: string }; Returns: boolean }
      if_document_copy_candidates: {
        Args: Record<PropertyKey, never>
        Returns: {
          bytes: number
          request_id: string
          source_path: string
          target_path: string
        }[]
      }
      if_document_copy_check: {
        Args: {
          p_bytes: number
          p_request: string
          p_source: string
          p_target: string
        }
        Returns: boolean
      }
      if_document_copy_claim: {
        Args: Record<PropertyKey, never>
        Returns: {
          bytes: number
          request_id: string
          source_path: string
          target_path: string
        }[]
      }
      if_document_copy_dispatch: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      if_document_copy_finish: {
        Args: {
          p_bytes: number
          p_removed: boolean
          p_request: string
          p_source: string
        }
        Returns: boolean
      }
      if_document_copy_result: {
        Args: { p_result: Json; p_token: string }
        Returns: undefined
      }
      insurer_request_snapshot: {
        Args: {
          r: Omit<
            Database["public"]["Tables"]["insurance_requests"]["Row"],
            Database["public"]["Tables"]["insurance_requests"]["ComputedFields"]
          >
        }
        Returns: Json
      }
      partner_requests_page: {
        Args: {
          p_actor: string
          p_page?: number
          p_partner: string
          p_q?: string
          p_status?: string
        }
        Returns: Json
      }
      payment_reminder_recipient: { Args: { p_request: string }; Returns: Json }
      prepare_document_copy: {
        Args: { p_final: string; p_request: string; p_source: string }
        Returns: undefined
      }
      price_grid_snapshot: { Args: { p_partner_id?: string }; Returns: Json }
      queue_weekly_cancelled_archives: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      record_client_refund: {
        Args: {
          p_actor: string
          p_amount: number
          p_date: string
          p_id: string
          p_method: string
          p_payment: string
          p_proof?: string
          p_reason: string
          p_reference: string
        }
        Returns: Json
      }
      record_notification_delivery: {
        Args: {
          p_at: string
          p_error?: string
          p_lease_token?: string
          p_provider_id: string
          p_status: string
        }
        Returns: boolean
      }
      retry_notification: {
        Args: { p_actor: string; p_id: string; p_reason: string }
        Returns: boolean
      }
      save_all_partner_price_grids: {
        Args: { p_ranges: Json; p_revision: string }
        Returns: Json
      }
      save_bank_settings: {
        Args: { p_actor: string; p_expected: Json; p_values: Json }
        Returns: Json
      }
      save_partner_draft: {
        Args: {
          p_actor_id: string
          p_expected_version: number
          p_partner_id: string
          p_payload: Json
        }
        Returns: number
      }
      save_price_grid: {
        Args: { p_expected: Json; p_partner_id?: string; p_ranges: Json }
        Returns: Json
      }
      submit_payment_receipt: {
        Args: {
          p_actor_id: string
          p_country: string
          p_document: Json
          p_partner_id: string
          p_pending_path: string
          p_phone: string
          p_request_code: string
          p_request_id: string
        }
        Returns: Json
      }
      unaccent: { Args: { "": string }; Returns: string }
      update_renewal: {
        Args: { p_action: string; p_actor: string; p_id: string }
        Returns: Json
      }
      void_client_refund: {
        Args: { p_actor: string; p_id: string; p_reason: string }
        Returns: Json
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

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const

```
