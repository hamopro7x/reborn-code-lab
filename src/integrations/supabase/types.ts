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
    PostgrestVersion: "14.17"
  }
  public: {
    Tables: {
      admin_notifications: {
        Row: {
          body: string | null
          created_at: string
          id: string
          kind: string
          meta: NonNullable<Json>
          read_at: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          created_at?: string
          id?: string
          kind: string
          meta?: NonNullable<Json>
          read_at?: string | null
          title: string
        }
        Update: {
          body?: string | null
          created_at?: string
          id?: string
          kind?: string
          meta?: NonNullable<Json>
          read_at?: string | null
          title?: string
        }
        Relationships: []
      }
      agent_devices: {
        Row: {
          app_version: string | null
          approved: boolean
          created_at: string
          device_id: string
          device_label: string | null
          employee_name: string | null
          id: string
          last_seen_at: string | null
          os: string | null
          secret_hash: string
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          app_version?: string | null
          approved?: boolean
          created_at?: string
          device_id: string
          device_label?: string | null
          employee_name?: string | null
          id?: string
          last_seen_at?: string | null
          os?: string | null
          secret_hash: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          app_version?: string | null
          approved?: boolean
          created_at?: string
          device_id?: string
          device_label?: string | null
          employee_name?: string | null
          id?: string
          last_seen_at?: string | null
          os?: string | null
          secret_hash?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      agent_enroll_codes: {
        Row: {
          code: string
          created_at: string
          created_by: string | null
          employee_name: string | null
          note: string | null
          target_user_id: string | null
          used_at: string | null
          used_by_device: string | null
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          created_by?: string | null
          employee_name?: string | null
          note?: string | null
          target_user_id?: string | null
          used_at?: string | null
          used_by_device?: string | null
        }
        Update: {
          code?: string
          created_at?: string
          created_by?: string | null
          employee_name?: string | null
          note?: string | null
          target_user_id?: string | null
          used_at?: string | null
          used_by_device?: string | null
        }
        Relationships: []
      }
      agent_pairings: {
        Row: {
          code: string
          created_at: string
          device_id: string
          device_label: string | null
          employee_name: string | null
          last_seen_at: string
          os: string | null
          secret_hash: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          device_id: string
          device_label?: string | null
          employee_name?: string | null
          last_seen_at?: string
          os?: string | null
          secret_hash: string
        }
        Update: {
          code?: string
          created_at?: string
          device_id?: string
          device_label?: string | null
          employee_name?: string | null
          last_seen_at?: string
          os?: string | null
          secret_hash?: string
        }
        Relationships: []
      }
      api_keys: {
        Row: {
          created_at: string
          created_by: string | null
          expires_at: string | null
          id: string
          key_hash: string
          key_prefix: string
          last_used_at: string | null
          name: string
          revoked_at: string | null
          scopes: string[]
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          key_hash: string
          key_prefix: string
          last_used_at?: string | null
          name: string
          revoked_at?: string | null
          scopes?: string[]
        }
        Update: {
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          key_hash?: string
          key_prefix?: string
          last_used_at?: string | null
          name?: string
          revoked_at?: string | null
          scopes?: string[]
        }
        Relationships: []
      }
      bybit_account_info: {
        Row: {
          account_id: string | null
          bonus: string | null
          created_at: string
          created_by: string | null
          email: string | null
          id: string
          mfa_code: string | null
          password: string | null
          phone: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_id?: string | null
          bonus?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          id?: string
          mfa_code?: string | null
          password?: string | null
          phone?: string | null
          updated_at?: string
        }
        Update: {
          account_id?: string | null
          bonus?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          id?: string
          mfa_code?: string | null
          password?: string | null
          phone?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "bybit_account_info_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "bybit_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      bybit_accounts: {
        Row: {
          created_at: string
          created_by: string | null
          email: string | null
          frozen: boolean
          frozen_until: string | null
          id: string
          monthly_cashback: number
          name: string
          provider: string
          sort_order: number
          uid: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          email?: string | null
          frozen?: boolean
          frozen_until?: string | null
          id?: string
          monthly_cashback?: number
          name?: string
          provider?: string
          sort_order?: number
          uid?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          email?: string | null
          frozen?: boolean
          frozen_until?: string | null
          id?: string
          monthly_cashback?: number
          name?: string
          provider?: string
          sort_order?: number
          uid?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      bybit_card_txns: {
        Row: {
          account_id: string
          amount: number | null
          confirmed_at: string | null
          created_at: string
          currency: string | null
          detail: NonNullable<Json>
          last_observed_at: string | null
          merchant: string | null
          pan4: string | null
          status: string | null
          txn_id: string
          txn_time: number
          txn_type: string | null
          bybit_trusted_manual: boolean | null
        }
        ComputedFields: "bybit_trusted_manual"
        Insert: {
          account_id: string
          amount?: number | null
          confirmed_at?: string | null
          created_at?: string
          currency?: string | null
          detail?: NonNullable<Json>
          last_observed_at?: string | null
          merchant?: string | null
          pan4?: string | null
          status?: string | null
          txn_id: string
          txn_time?: number
          txn_type?: string | null
        }
        Update: {
          account_id?: string
          amount?: number | null
          confirmed_at?: string | null
          created_at?: string
          currency?: string | null
          detail?: NonNullable<Json>
          last_observed_at?: string | null
          merchant?: string | null
          pan4?: string | null
          status?: string | null
          txn_id?: string
          txn_time?: number
          txn_type?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bybit_card_txns_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "bybit_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      bybit_cards: {
        Row: {
          account_id: string | null
          brand: string
          created_at: string
          created_by: string
          currency: string
          cvv: string | null
          expiry: string | null
          full_number: string | null
          id: string
          name: string | null
          pan4: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_id?: string | null
          brand?: string
          created_at?: string
          created_by: string
          currency?: string
          cvv?: string | null
          expiry?: string | null
          full_number?: string | null
          id?: string
          name?: string | null
          pan4: string
          status?: string
          updated_at?: string
        }
        Update: {
          account_id?: string | null
          brand?: string
          created_at?: string
          created_by?: string
          currency?: string
          cvv?: string | null
          expiry?: string | null
          full_number?: string | null
          id?: string
          name?: string | null
          pan4?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "bybit_cards_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "bybit_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      bybit_ingest_fences: {
        Row: {
          account_id: string
          observed_at: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          observed_at: string
        }
        Update: {
          account_id?: string
          observed_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "bybit_ingest_fences_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: true
            referencedRelation: "bybit_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      bybit_ledger: {
        Row: {
          account_id: string | null
          amount: number
          created_at: string
          currency: string
          detail: NonNullable<Json>
          direction: string
          fee: number
          id: string
          kind: string
          occurred_at: string
          ref_id: string
          status: string
          title: string
        }
        ComputedFields: never
        Insert: {
          account_id?: string | null
          amount?: number
          created_at?: string
          currency?: string
          detail?: NonNullable<Json>
          direction?: string
          fee?: number
          id?: string
          kind: string
          occurred_at?: string
          ref_id: string
          status?: string
          title?: string
        }
        Update: {
          account_id?: string | null
          amount?: number
          created_at?: string
          currency?: string
          detail?: NonNullable<Json>
          direction?: string
          fee?: number
          id?: string
          kind?: string
          occurred_at?: string
          ref_id?: string
          status?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "bybit_ledger_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "bybit_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      bybit_reversal_audit: {
        Row: {
          account_id: string
          decided_at: string
          decided_by: string
          event_id: string
          evidence: NonNullable<Json>
          id: number
          source: string
          target_id: string | null
        }
        ComputedFields: never
        Insert: {
          account_id: string
          decided_at?: string
          decided_by: string
          event_id: string
          evidence: NonNullable<Json>
          id?: never
          source: string
          target_id?: string | null
        }
        Update: {
          account_id?: string
          decided_at?: string
          decided_by?: string
          event_id?: string
          evidence?: NonNullable<Json>
          id?: never
          source?: string
          target_id?: string | null
        }
        Relationships: []
      }
      bybit_reversal_cases: {
        Row: {
          account_id: string
          candidate_ids: string[]
          decided_at: string | null
          decided_by: string | null
          event_id: string
          source: string | null
          state: string
          target_id: string | null
        }
        ComputedFields: never
        Insert: {
          account_id: string
          candidate_ids?: string[]
          decided_at?: string | null
          decided_by?: string | null
          event_id: string
          source?: string | null
          state?: string
          target_id?: string | null
        }
        Update: {
          account_id?: string
          candidate_ids?: string[]
          decided_at?: string | null
          decided_by?: string | null
          event_id?: string
          source?: string | null
          state?: string
          target_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bybit_reversal_cases_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "bybit_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      bybit_sync_state: {
        Row: {
          id: string
          last_result: NonNullable<Json>
          last_run_at: string | null
          lease_until: string | null
          paused: boolean
        }
        ComputedFields: never
        Insert: {
          id: string
          last_result?: NonNullable<Json>
          last_run_at?: string | null
          lease_until?: string | null
          paused?: boolean
        }
        Update: {
          id?: string
          last_result?: NonNullable<Json>
          last_run_at?: string | null
          lease_until?: string | null
          paused?: boolean
        }
        Relationships: []
      }
      bybit_withdrawal_requests: {
        Row: {
          account_id: string
          amount: number
          bybit_request_id: string
          bybit_withdrawal_id: string | null
          chain: string
          client_request_id: string
          coin: string
          created_at: string
          created_by: string | null
          destination_last4: string
          destination_sha256: string
          error_code: string | null
          error_message: string | null
          id: string
          payload_fingerprint: string
          reconciled_at: string | null
          status: string
          submitted_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          amount: number
          bybit_request_id: string
          bybit_withdrawal_id?: string | null
          chain: string
          client_request_id: string
          coin: string
          created_at?: string
          created_by?: string | null
          destination_last4: string
          destination_sha256: string
          error_code?: string | null
          error_message?: string | null
          id?: string
          payload_fingerprint: string
          reconciled_at?: string | null
          status?: string
          submitted_at?: string | null
          updated_at?: string
        }
        Update: {
          account_id?: string
          amount?: number
          bybit_request_id?: string
          bybit_withdrawal_id?: string | null
          chain?: string
          client_request_id?: string
          coin?: string
          created_at?: string
          created_by?: string | null
          destination_last4?: string
          destination_sha256?: string
          error_code?: string | null
          error_message?: string | null
          id?: string
          payload_fingerprint?: string
          reconciled_at?: string | null
          status?: string
          submitted_at?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      card_transactions: {
        Row: {
          amount: number
          card_last4: string | null
          created_at: string
          currency_code: string
          external_id: string | null
          id: string
          merchant: string
          notes: string | null
          occurred_at: string
          raw: NonNullable<Json>
          source: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          card_last4?: string | null
          created_at?: string
          currency_code?: string
          external_id?: string | null
          id?: string
          merchant: string
          notes?: string | null
          occurred_at?: string
          raw?: NonNullable<Json>
          source?: string
          status?: string
          updated_at?: string
        }
        Update: {
          amount?: number
          card_last4?: string | null
          created_at?: string
          currency_code?: string
          external_id?: string | null
          id?: string
          merchant?: string
          notes?: string | null
          occurred_at?: string
          raw?: NonNullable<Json>
          source?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      categories: {
        Row: {
          active: boolean
          banner_image: string | null
          created_at: string
          description: string | null
          icon: string | null
          id: string
          name: string
          parent_id: string | null
          slug: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          banner_image?: string | null
          created_at?: string
          description?: string | null
          icon?: string | null
          id?: string
          name: string
          parent_id?: string | null
          slug: string
          sort_order?: number
        }
        Update: {
          active?: boolean
          banner_image?: string | null
          created_at?: string
          description?: string | null
          icon?: string | null
          id?: string
          name?: string
          parent_id?: string | null
          slug?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "categories_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      countdown_timers: {
        Row: {
          active: boolean
          created_at: string
          ends_at: string
          id: string
          subtitle: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          ends_at: string
          id?: string
          subtitle?: string | null
          title: string
        }
        Update: {
          active?: boolean
          created_at?: string
          ends_at?: string
          id?: string
          subtitle?: string | null
          title?: string
        }
        Relationships: []
      }
      countries: {
        Row: {
          active: boolean
          code: string
          currency_code: string
          dial_code: string
          flag: string | null
          name_ar: string
          name_en: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          code: string
          currency_code: string
          dial_code: string
          flag?: string | null
          name_ar: string
          name_en: string
          sort_order?: number
        }
        Update: {
          active?: boolean
          code?: string
          currency_code?: string
          dial_code?: string
          flag?: string | null
          name_ar?: string
          name_en?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "countries_currency_code_fkey"
            columns: ["currency_code"]
            isOneToOne: false
            referencedRelation: "currencies"
            referencedColumns: ["code"]
          },
        ]
      }
      course_access: {
        Row: {
          course_id: string
          created_at: string
          granted_by: string | null
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          course_id: string
          created_at?: string
          granted_by?: string | null
          id?: string
          user_id: string
        }
        Update: {
          course_id?: string
          created_at?: string
          granted_by?: string | null
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_access_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      course_lessons: {
        Row: {
          course_id: string
          created_at: string
          description: string | null
          duration_sec: number | null
          id: string
          sort_order: number
          title: string
          updated_at: string
          video_path: string
        }
        ComputedFields: never
        Insert: {
          course_id: string
          created_at?: string
          description?: string | null
          duration_sec?: number | null
          id?: string
          sort_order?: number
          title: string
          updated_at?: string
          video_path: string
        }
        Update: {
          course_id?: string
          created_at?: string
          description?: string | null
          duration_sec?: number | null
          id?: string
          sort_order?: number
          title?: string
          updated_at?: string
          video_path?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_lessons_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      course_progress: {
        Row: {
          completed_at: string | null
          created_at: string
          id: string
          lesson_id: string
          updated_at: string
          user_id: string
          watched_seconds: number
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string
          id?: string
          lesson_id: string
          updated_at?: string
          user_id: string
          watched_seconds?: number
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          id?: string
          lesson_id?: string
          updated_at?: string
          user_id?: string
          watched_seconds?: number
        }
        Relationships: [
          {
            foreignKeyName: "course_progress_lesson_id_fkey"
            columns: ["lesson_id"]
            isOneToOne: false
            referencedRelation: "course_lessons"
            referencedColumns: ["id"]
          },
        ]
      }
      courses: {
        Row: {
          cover_url: string | null
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          is_published: boolean
          sort_order: number
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cover_url?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_published?: boolean
          sort_order?: number
          title: string
          updated_at?: string
        }
        Update: {
          cover_url?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_published?: boolean
          sort_order?: number
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      currencies: {
        Row: {
          active: boolean
          code: string
          name: string
          sort_order: number
          symbol: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          code: string
          name: string
          sort_order?: number
          symbol: string
        }
        Update: {
          active?: boolean
          code?: string
          name?: string
          sort_order?: number
          symbol?: string
        }
        Relationships: []
      }
      employee_face_enroll: {
        Row: {
          created_at: string
          created_by: string | null
          image_path: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          image_path: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          image_path?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      exchange_rates: {
        Row: {
          currency_code: string
          rate_from_egp: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          currency_code: string
          rate_from_egp: number
          updated_at?: string
        }
        Update: {
          currency_code?: string
          rate_from_egp?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "exchange_rates_currency_code_fkey"
            columns: ["currency_code"]
            isOneToOne: true
            referencedRelation: "currencies"
            referencedColumns: ["code"]
          },
        ]
      }
      hero_banners: {
        Row: {
          active: boolean
          background_color: string | null
          badges: NonNullable<Json>
          button_size: number
          buttons: NonNullable<Json>
          buttons_position: string
          content_position_x: string
          content_position_y: string
          created_at: string
          device: string
          gap_subtitle_buttons: number
          gap_title_subtitle: number
          id: string
          media_fit: string
          media_path: string | null
          media_type: string
          media_url: string | null
          overlay_color: string
          overlay_enabled: boolean
          overlay_opacity: number
          positions: NonNullable<Json>
          poster_path: string | null
          poster_url: string | null
          show_subtitle: boolean
          show_subtitle2: boolean
          show_title: boolean
          sort_order: number
          subtitle: string
          subtitle_size: number
          subtitle_size_mobile: number
          subtitle2: string
          subtitle2_size: number
          subtitle2_size_mobile: number
          text_align: string
          title: string
          title_size: number
          title_size_mobile: number
          updated_at: string
          video_autoplay: boolean
          video_loop: boolean
          video_muted: boolean
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          background_color?: string | null
          badges?: NonNullable<Json>
          button_size?: number
          buttons?: NonNullable<Json>
          buttons_position?: string
          content_position_x?: string
          content_position_y?: string
          created_at?: string
          device?: string
          gap_subtitle_buttons?: number
          gap_title_subtitle?: number
          id?: string
          media_fit?: string
          media_path?: string | null
          media_type?: string
          media_url?: string | null
          overlay_color?: string
          overlay_enabled?: boolean
          overlay_opacity?: number
          positions?: NonNullable<Json>
          poster_path?: string | null
          poster_url?: string | null
          show_subtitle?: boolean
          show_subtitle2?: boolean
          show_title?: boolean
          sort_order?: number
          subtitle?: string
          subtitle_size?: number
          subtitle_size_mobile?: number
          subtitle2?: string
          subtitle2_size?: number
          subtitle2_size_mobile?: number
          text_align?: string
          title?: string
          title_size?: number
          title_size_mobile?: number
          updated_at?: string
          video_autoplay?: boolean
          video_loop?: boolean
          video_muted?: boolean
        }
        Update: {
          active?: boolean
          background_color?: string | null
          badges?: NonNullable<Json>
          button_size?: number
          buttons?: NonNullable<Json>
          buttons_position?: string
          content_position_x?: string
          content_position_y?: string
          created_at?: string
          device?: string
          gap_subtitle_buttons?: number
          gap_title_subtitle?: number
          id?: string
          media_fit?: string
          media_path?: string | null
          media_type?: string
          media_url?: string | null
          overlay_color?: string
          overlay_enabled?: boolean
          overlay_opacity?: number
          positions?: NonNullable<Json>
          poster_path?: string | null
          poster_url?: string | null
          show_subtitle?: boolean
          show_subtitle2?: boolean
          show_title?: boolean
          sort_order?: number
          subtitle?: string
          subtitle_size?: number
          subtitle_size_mobile?: number
          subtitle2?: string
          subtitle2_size?: number
          subtitle2_size_mobile?: number
          text_align?: string
          title?: string
          title_size?: number
          title_size_mobile?: number
          updated_at?: string
          video_autoplay?: boolean
          video_loop?: boolean
          video_muted?: boolean
        }
        Relationships: []
      }
      mail_account_secrets: {
        Row: {
          access_expires_at: string | null
          access_token_ciphertext: string | null
          account_id: string
          refresh_token_ciphertext: string
          scopes: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          access_expires_at?: string | null
          access_token_ciphertext?: string | null
          account_id: string
          refresh_token_ciphertext: string
          scopes?: string | null
          updated_at?: string
        }
        Update: {
          access_expires_at?: string | null
          access_token_ciphertext?: string | null
          account_id?: string
          refresh_token_ciphertext?: string
          scopes?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "mail_account_secrets_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: true
            referencedRelation: "mail_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      mail_accounts: {
        Row: {
          created_at: string
          created_by: string | null
          display_name: string | null
          email: string
          history_id: string | null
          id: string
          last_error: string | null
          last_sync_at: string | null
          linked_at: string
          status: string
          sync_lease_until: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          display_name?: string | null
          email: string
          history_id?: string | null
          id?: string
          last_error?: string | null
          last_sync_at?: string | null
          linked_at?: string
          status?: string
          sync_lease_until?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          display_name?: string | null
          email?: string
          history_id?: string | null
          id?: string
          last_error?: string | null
          last_sync_at?: string | null
          linked_at?: string
          status?: string
          sync_lease_until?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      mail_activity: {
        Row: {
          account_id: string | null
          action: string
          actor_id: string | null
          created_at: string
          id: number
          message_id: string | null
          meta: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          account_id?: string | null
          action: string
          actor_id?: string | null
          created_at?: string
          id?: number
          message_id?: string | null
          meta?: NonNullable<Json>
        }
        Update: {
          account_id?: string | null
          action?: string
          actor_id?: string | null
          created_at?: string
          id?: number
          message_id?: string | null
          meta?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "mail_activity_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "mail_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mail_activity_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "mail_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      mail_attachments: {
        Row: {
          filename: string
          gmail_attachment_id: string
          id: string
          message_id: string
          mime_type: string | null
          size_bytes: number | null
        }
        ComputedFields: never
        Insert: {
          filename: string
          gmail_attachment_id: string
          id?: string
          message_id: string
          mime_type?: string | null
          size_bytes?: number | null
        }
        Update: {
          filename?: string
          gmail_attachment_id?: string
          id?: string
          message_id?: string
          mime_type?: string | null
          size_bytes?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "mail_attachments_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "mail_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      mail_drafts: {
        Row: {
          account_id: string
          body: string
          cc_addr: string
          created_by: string | null
          id: string
          reply_to_message_id: string | null
          subject: string
          to_addr: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          body?: string
          cc_addr?: string
          created_by?: string | null
          id?: string
          reply_to_message_id?: string | null
          subject?: string
          to_addr?: string
          updated_at?: string
        }
        Update: {
          account_id?: string
          body?: string
          cc_addr?: string
          created_by?: string | null
          id?: string
          reply_to_message_id?: string | null
          subject?: string
          to_addr?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "mail_drafts_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "mail_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mail_drafts_reply_to_message_id_fkey"
            columns: ["reply_to_message_id"]
            isOneToOne: false
            referencedRelation: "mail_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      mail_labels: {
        Row: {
          color: string
          created_at: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          color?: string
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          color?: string
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      mail_local_tombstones: {
        Row: {
          account_id: string
          deleted_at: string
          deleted_by: string | null
          gmail_message_id: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          deleted_at?: string
          deleted_by?: string | null
          gmail_message_id: string
        }
        Update: {
          account_id?: string
          deleted_at?: string
          deleted_by?: string | null
          gmail_message_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mail_local_tombstones_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "mail_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      mail_messages: {
        Row: {
          account_id: string
          archived: boolean
          body_html: string | null
          body_text: string | null
          cc_addr: string | null
          created_at: string
          folder: string
          from_addr: string | null
          gmail_message_id: string
          gmail_thread_id: string | null
          has_attachments: boolean
          id: string
          internal_date: string
          is_read: boolean
          label_ids: string[]
          read_at: string | null
          read_by: string | null
          rfc_message_id: string | null
          rfc_references: string | null
          sender_logo_url: string | null
          snippet: string | null
          starred: boolean
          subject: string | null
          to_addr: string | null
          trashed_at: string | null
        }
        ComputedFields: never
        Insert: {
          account_id: string
          archived?: boolean
          body_html?: string | null
          body_text?: string | null
          cc_addr?: string | null
          created_at?: string
          folder?: string
          from_addr?: string | null
          gmail_message_id: string
          gmail_thread_id?: string | null
          has_attachments?: boolean
          id?: string
          internal_date: string
          is_read?: boolean
          label_ids?: string[]
          read_at?: string | null
          read_by?: string | null
          rfc_message_id?: string | null
          rfc_references?: string | null
          sender_logo_url?: string | null
          snippet?: string | null
          starred?: boolean
          subject?: string | null
          to_addr?: string | null
          trashed_at?: string | null
        }
        Update: {
          account_id?: string
          archived?: boolean
          body_html?: string | null
          body_text?: string | null
          cc_addr?: string | null
          created_at?: string
          folder?: string
          from_addr?: string | null
          gmail_message_id?: string
          gmail_thread_id?: string | null
          has_attachments?: boolean
          id?: string
          internal_date?: string
          is_read?: boolean
          label_ids?: string[]
          read_at?: string | null
          read_by?: string | null
          rfc_message_id?: string | null
          rfc_references?: string | null
          sender_logo_url?: string | null
          snippet?: string | null
          starred?: boolean
          subject?: string | null
          to_addr?: string | null
          trashed_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "mail_messages_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "mail_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      mail_notifications: {
        Row: {
          created_at: string
          id: string
          message_id: string
          seen_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          message_id: string
          seen_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          message_id?: string
          seen_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mail_notifications_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "mail_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      mail_oauth_states: {
        Row: {
          created_at: string
          expires_at: string
          state_hash: string
          used_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at: string
          state_hash: string
          used_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          state_hash?: string
          used_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      order_items: {
        Row: {
          id: string
          order_id: string
          product_id: string | null
          product_name: string
          quantity: number
          unit_price: number
          warranty_days: number
        }
        ComputedFields: never
        Insert: {
          id?: string
          order_id: string
          product_id?: string | null
          product_name: string
          quantity?: number
          unit_price: number
          warranty_days?: number
        }
        Update: {
          id?: string
          order_id?: string
          product_id?: string | null
          product_name?: string
          quantity?: number
          unit_price?: number
          warranty_days?: number
        }
        Relationships: [
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          admin_notes: string | null
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string
          currency_code: string
          customer_country: string
          customer_email: string
          customer_name: string
          customer_phone: string
          device_id: string | null
          dial_code: string
          discount_amount: number
          id: string
          order_code: string
          payment_method_id: string | null
          payment_screenshot: string | null
          status: Database["public"]["Enums"]["order_status"]
          subtotal: number
          total: number
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          admin_notes?: string | null
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          currency_code: string
          customer_country: string
          customer_email: string
          customer_name: string
          customer_phone: string
          device_id?: string | null
          dial_code: string
          discount_amount?: number
          id?: string
          order_code: string
          payment_method_id?: string | null
          payment_screenshot?: string | null
          status?: Database["public"]["Enums"]["order_status"]
          subtotal: number
          total: number
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          admin_notes?: string | null
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          currency_code?: string
          customer_country?: string
          customer_email?: string
          customer_name?: string
          customer_phone?: string
          device_id?: string | null
          dial_code?: string
          discount_amount?: number
          id?: string
          order_code?: string
          payment_method_id?: string | null
          payment_screenshot?: string | null
          status?: Database["public"]["Enums"]["order_status"]
          subtotal?: number
          total?: number
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "orders_currency_code_fkey"
            columns: ["currency_code"]
            isOneToOne: false
            referencedRelation: "currencies"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "orders_payment_method_id_fkey"
            columns: ["payment_method_id"]
            isOneToOne: false
            referencedRelation: "payment_methods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_payment_method_id_fkey"
            columns: ["payment_method_id"]
            isOneToOne: false
            referencedRelation: "payment_methods_public"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_methods: {
        Row: {
          account_label: string
          account_name: string | null
          account_name_label: string
          account_number: string | null
          active: boolean
          country_code: string | null
          created_at: string
          display_type: string
          icon: string | null
          id: string
          instructions: string | null
          name: string
          network_icon: string | null
          show_account_name: boolean
          show_amount: boolean
          show_instructions: boolean
          sort_order: number
          type: string
        }
        ComputedFields: never
        Insert: {
          account_label?: string
          account_name?: string | null
          account_name_label?: string
          account_number?: string | null
          active?: boolean
          country_code?: string | null
          created_at?: string
          display_type?: string
          icon?: string | null
          id?: string
          instructions?: string | null
          name: string
          network_icon?: string | null
          show_account_name?: boolean
          show_amount?: boolean
          show_instructions?: boolean
          sort_order?: number
          type: string
        }
        Update: {
          account_label?: string
          account_name?: string | null
          account_name_label?: string
          account_number?: string | null
          active?: boolean
          country_code?: string | null
          created_at?: string
          display_type?: string
          icon?: string | null
          id?: string
          instructions?: string | null
          name?: string
          network_icon?: string | null
          show_account_name?: boolean
          show_amount?: boolean
          show_instructions?: boolean
          sort_order?: number
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_methods_country_code_fkey"
            columns: ["country_code"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["code"]
          },
        ]
      }
      product_prices: {
        Row: {
          currency_code: string
          id: string
          price: number
          product_id: string
        }
        ComputedFields: never
        Insert: {
          currency_code: string
          id?: string
          price: number
          product_id: string
        }
        Update: {
          currency_code?: string
          id?: string
          price?: number
          product_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_prices_currency_code_fkey"
            columns: ["currency_code"]
            isOneToOne: false
            referencedRelation: "currencies"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "product_prices_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          active: boolean
          base_price_egp: number
          category_id: string | null
          created_at: string
          description: string | null
          discount_ends_at: string | null
          discount_percent: number
          featured: boolean
          gallery: string[]
          id: string
          main_image: string | null
          name: string
          refund_text: string | null
          short_description: string | null
          slug: string
          sort_order: number
          updated_at: string
          upsell_ids: string[]
          warranty_days: number
          warranty_text: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          base_price_egp?: number
          category_id?: string | null
          created_at?: string
          description?: string | null
          discount_ends_at?: string | null
          discount_percent?: number
          featured?: boolean
          gallery?: string[]
          id?: string
          main_image?: string | null
          name: string
          refund_text?: string | null
          short_description?: string | null
          slug: string
          sort_order?: number
          updated_at?: string
          upsell_ids?: string[]
          warranty_days?: number
          warranty_text?: string | null
        }
        Update: {
          active?: boolean
          base_price_egp?: number
          category_id?: string | null
          created_at?: string
          description?: string | null
          discount_ends_at?: string | null
          discount_percent?: number
          featured?: boolean
          gallery?: string[]
          id?: string
          main_image?: string | null
          name?: string
          refund_text?: string | null
          short_description?: string | null
          slug?: string
          sort_order?: number
          updated_at?: string
          upsell_ids?: string[]
          warranty_days?: number
          warranty_text?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "products_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          country_code: string | null
          created_at: string
          email: string | null
          full_name: string | null
          id: string
          phone: string | null
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          country_code?: string | null
          created_at?: string
          email?: string | null
          full_name?: string | null
          id: string
          phone?: string | null
        }
        Update: {
          avatar_url?: string | null
          country_code?: string | null
          created_at?: string
          email?: string | null
          full_name?: string | null
          id?: string
          phone?: string | null
        }
        Relationships: []
      }
      public_rate_limits: {
        Row: {
          bucket_hash: string
          hits: number
          updated_at: string
          window_started_at: string
        }
        ComputedFields: never
        Insert: {
          bucket_hash: string
          hits: number
          updated_at?: string
          window_started_at: string
        }
        Update: {
          bucket_hash?: string
          hits?: number
          updated_at?: string
          window_started_at?: string
        }
        Relationships: []
      }
      remote_access: {
        Row: {
          access_code: string | null
          created_at: string
          device_label: string | null
          employee_id: string | null
          employee_name: string
          id: string
          is_active: boolean
          last_connected_at: string | null
          notes: string | null
          remote_url: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          access_code?: string | null
          created_at?: string
          device_label?: string | null
          employee_id?: string | null
          employee_name: string
          id?: string
          is_active?: boolean
          last_connected_at?: string | null
          notes?: string | null
          remote_url: string
          updated_at?: string
        }
        Update: {
          access_code?: string | null
          created_at?: string
          device_label?: string | null
          employee_id?: string | null
          employee_name?: string
          id?: string
          is_active?: boolean
          last_connected_at?: string | null
          notes?: string | null
          remote_url?: string
          updated_at?: string
        }
        Relationships: []
      }
      reviews: {
        Row: {
          approved: boolean
          comment: string | null
          created_at: string
          customer_name: string
          id: string
          product_id: string
          rating: number
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          approved?: boolean
          comment?: string | null
          created_at?: string
          customer_name: string
          id?: string
          product_id: string
          rating: number
          user_id?: string | null
        }
        Update: {
          approved?: boolean
          comment?: string | null
          created_at?: string
          customer_name?: string
          id?: string
          product_id?: string
          rating?: number
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "reviews_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      screenshare_signals: {
        Row: {
          created_at: string
          device_id: string
          expires_at: string
          id: string
          payload: NonNullable<Json>
          sender: string
          viewer_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          device_id: string
          expires_at?: string
          id?: string
          payload: NonNullable<Json>
          sender: string
          viewer_id: string
        }
        Update: {
          created_at?: string
          device_id?: string
          expires_at?: string
          id?: string
          payload?: NonNullable<Json>
          sender?: string
          viewer_id?: string
        }
        Relationships: []
      }
      site_settings: {
        Row: {
          key: string
          updated_at: string
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          key: string
          updated_at?: string
          value: NonNullable<Json>
        }
        Update: {
          key?: string
          updated_at?: string
          value?: NonNullable<Json>
        }
        Relationships: []
      }
      staff_chat_attachments: {
        Row: {
          comment_id: string | null
          created_at: string
          id: string
          message_id: string | null
          mime: string
          name: string
          path: string
          ready: boolean
          size: number
          uploader_id: string
        }
        ComputedFields: never
        Insert: {
          comment_id?: string | null
          created_at?: string
          id?: string
          message_id?: string | null
          mime: string
          name: string
          path: string
          ready?: boolean
          size: number
          uploader_id: string
        }
        Update: {
          comment_id?: string | null
          created_at?: string
          id?: string
          message_id?: string | null
          mime?: string
          name?: string
          path?: string
          ready?: boolean
          size?: number
          uploader_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_chat_attachments_comment_id_fkey"
            columns: ["comment_id"]
            isOneToOne: false
            referencedRelation: "staff_chat_comments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_chat_attachments_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "staff_chat_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_chat_audit: {
        Row: {
          action: string
          actor_id: string
          created_at: string
          id: string
          message_id: string | null
          previous: Json | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id: string
          created_at?: string
          id?: string
          message_id?: string | null
          previous?: Json | null
        }
        Update: {
          action?: string
          actor_id?: string
          created_at?: string
          id?: string
          message_id?: string | null
          previous?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "staff_chat_audit_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "staff_chat_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_chat_comment_notifications: {
        Row: {
          comment_id: string
          created_at: string
          seen_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          comment_id: string
          created_at?: string
          seen_at?: string | null
          user_id: string
        }
        Update: {
          comment_id?: string
          created_at?: string
          seen_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_chat_comment_notifications_comment_id_fkey"
            columns: ["comment_id"]
            isOneToOne: false
            referencedRelation: "staff_chat_comments"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_chat_comment_receipts: {
        Row: {
          comment_id: string
          created_at: string
          read_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          comment_id: string
          created_at?: string
          read_at?: string | null
          user_id: string
        }
        Update: {
          comment_id?: string
          created_at?: string
          read_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_chat_comment_receipts_comment_id_fkey"
            columns: ["comment_id"]
            isOneToOne: false
            referencedRelation: "staff_chat_comments"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_chat_comments: {
        Row: {
          body: string
          created_at: string
          id: string
          mandatory: boolean
          mandatory_mentions: string[]
          mentions: string[]
          message_id: string
          sender_id: string
          sender_name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          id?: string
          mandatory?: boolean
          mandatory_mentions?: string[]
          mentions?: string[]
          message_id: string
          sender_id: string
          sender_name: string
          updated_at?: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          mandatory?: boolean
          mandatory_mentions?: string[]
          mentions?: string[]
          message_id?: string
          sender_id?: string
          sender_name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_chat_comments_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "staff_chat_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_chat_events: {
        Row: {
          id: boolean
          version: number
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          version?: number
        }
        Update: {
          id?: boolean
          version?: number
        }
        Relationships: []
      }
      staff_chat_group: {
        Row: {
          created_at: string
          id: boolean
          is_open: boolean
          owner_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: boolean
          is_open?: boolean
          owner_id: string
        }
        Update: {
          created_at?: string
          id?: boolean
          is_open?: boolean
          owner_id?: string
        }
        Relationships: []
      }
      staff_chat_hidden: {
        Row: {
          hidden_at: string
          message_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          hidden_at?: string
          message_id: string
          user_id: string
        }
        Update: {
          hidden_at?: string
          message_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_chat_hidden_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "staff_chat_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_chat_messages: {
        Row: {
          body: string
          created_at: string
          deleted_at: string | null
          edited_at: string | null
          id: string
          mandatory: boolean
          mandatory_mentions: string[] | null
          mentions: string[]
          poll: Json | null
          sender_id: string
          sender_name: string
        }
        ComputedFields: never
        Insert: {
          body?: string
          created_at?: string
          deleted_at?: string | null
          edited_at?: string | null
          id?: string
          mandatory?: boolean
          mandatory_mentions?: string[] | null
          mentions?: string[]
          poll?: Json | null
          sender_id: string
          sender_name: string
        }
        Update: {
          body?: string
          created_at?: string
          deleted_at?: string | null
          edited_at?: string | null
          id?: string
          mandatory?: boolean
          mandatory_mentions?: string[] | null
          mentions?: string[]
          poll?: Json | null
          sender_id?: string
          sender_name?: string
        }
        Relationships: []
      }
      staff_chat_notifications: {
        Row: {
          message_id: string
          seen_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          message_id: string
          seen_at?: string | null
          user_id: string
        }
        Update: {
          message_id?: string
          seen_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_chat_notifications_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "staff_chat_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_chat_receipts: {
        Row: {
          message_id: string
          read_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          message_id: string
          read_at?: string | null
          user_id: string
        }
        Update: {
          message_id?: string
          read_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_chat_receipts_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "staff_chat_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_chat_votes: {
        Row: {
          choices: number[]
          message_id: string
          user_id: string
          voted_at: string
        }
        ComputedFields: never
        Insert: {
          choices: number[]
          message_id: string
          user_id: string
          voted_at?: string
        }
        Update: {
          choices?: number[]
          message_id?: string
          user_id?: string
          voted_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_chat_votes_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "staff_chat_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      tiktok_account_secrets: {
        Row: {
          access_expires_at: string
          access_token_ciphertext: string
          account_id: string
          refresh_expires_at: string | null
          refresh_token_ciphertext: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          access_expires_at: string
          access_token_ciphertext: string
          account_id: string
          refresh_expires_at?: string | null
          refresh_token_ciphertext: string
          updated_at?: string
        }
        Update: {
          access_expires_at?: string
          access_token_ciphertext?: string
          account_id?: string
          refresh_expires_at?: string | null
          refresh_token_ciphertext?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tiktok_account_secrets_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: true
            referencedRelation: "tiktok_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      tiktok_accounts: {
        Row: {
          avatar_url: string | null
          bio_description: string | null
          coin_balance: number | null
          coin_balance_checked_at: string | null
          coin_balance_username: string | null
          display_name: string
          id: string
          linked_at: string
          linked_by: string | null
          open_id: string
          profile_url: string | null
          scope: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          bio_description?: string | null
          coin_balance?: number | null
          coin_balance_checked_at?: string | null
          coin_balance_username?: string | null
          display_name: string
          id?: string
          linked_at?: string
          linked_by?: string | null
          open_id: string
          profile_url?: string | null
          scope?: string
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          bio_description?: string | null
          coin_balance?: number | null
          coin_balance_checked_at?: string | null
          coin_balance_username?: string | null
          display_name?: string
          id?: string
          linked_at?: string
          linked_by?: string | null
          open_id?: string
          profile_url?: string | null
          scope?: string
          updated_at?: string
        }
        Relationships: []
      }
      tiktok_browser_sessions: {
        Row: {
          account_id: string | null
          approved_at: string | null
          approved_by: string | null
          balance: number | null
          claim_token: string | null
          coins: number | null
          created_at: string
          currency: string | null
          expires_at: string
          generation: string
          id: string
          lease_until: string | null
          max_minor: number | null
          order_id: string | null
          qr_image: string | null
          receipt: string | null
          status: string
          updated_at: string
          username: string | null
        }
        ComputedFields: never
        Insert: {
          account_id?: string | null
          approved_at?: string | null
          approved_by?: string | null
          balance?: number | null
          claim_token?: string | null
          coins?: number | null
          created_at?: string
          currency?: string | null
          expires_at?: string
          generation?: string
          id?: string
          lease_until?: string | null
          max_minor?: number | null
          order_id?: string | null
          qr_image?: string | null
          receipt?: string | null
          status?: string
          updated_at?: string
          username?: string | null
        }
        Update: {
          account_id?: string | null
          approved_at?: string | null
          approved_by?: string | null
          balance?: number | null
          claim_token?: string | null
          coins?: number | null
          created_at?: string
          currency?: string | null
          expires_at?: string
          generation?: string
          id?: string
          lease_until?: string | null
          max_minor?: number | null
          order_id?: string | null
          qr_image?: string | null
          receipt?: string | null
          status?: string
          updated_at?: string
          username?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tiktok_browser_sessions_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "tiktok_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tiktok_browser_sessions_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      tiktok_jobs: {
        Row: {
          amount_egp: number
          attempts: number
          claimed_at: string | null
          coins: number
          created_at: string
          error: string | null
          finished_at: string | null
          id: string
          order_id: string
          qr_image: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_egp?: number
          attempts?: number
          claimed_at?: string | null
          coins: number
          created_at?: string
          error?: string | null
          finished_at?: string | null
          id?: string
          order_id: string
          qr_image?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          amount_egp?: number
          attempts?: number
          claimed_at?: string | null
          coins?: number
          created_at?: string
          error?: string | null
          finished_at?: string | null
          id?: string
          order_id?: string
          qr_image?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tiktok_jobs_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      tiktok_oauth_states: {
        Row: {
          created_at: string
          expires_at: string
          id: string
          state_hash: string
          used_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at: string
          id?: string
          state_hash: string
          used_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          id?: string
          state_hash?: string
          used_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      tiktok_order_links: {
        Row: {
          account_id: string | null
          created_at: string
          display_name: string
          order_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_id?: string | null
          created_at?: string
          display_name?: string
          order_id: string
          updated_at?: string
        }
        Update: {
          account_id?: string | null
          created_at?: string
          display_name?: string
          order_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tiktok_order_links_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "tiktok_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tiktok_order_links_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      tiktok_order_oauth_states: {
        Row: {
          created_at: string
          expires_at: string
          order_id: string
          state_hash: string
          updated_at: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at: string
          order_id: string
          state_hash: string
          updated_at?: string
          used_at?: string | null
        }
        Update: {
          created_at?: string
          expires_at?: string
          order_id?: string
          state_hash?: string
          updated_at?: string
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tiktok_order_oauth_states_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      user_devices: {
        Row: {
          device_fingerprint: string
          device_label: string | null
          first_seen_at: string
          hw_signature: string | null
          id: string
          ip: string | null
          last_seen_at: string
          user_agent: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          device_fingerprint: string
          device_label?: string | null
          first_seen_at?: string
          hw_signature?: string | null
          id?: string
          ip?: string | null
          last_seen_at?: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          device_fingerprint?: string
          device_label?: string | null
          first_seen_at?: string
          hw_signature?: string | null
          id?: string
          ip?: string | null
          last_seen_at?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          permissions: NonNullable<Json>
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          permissions?: NonNullable<Json>
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          permissions?: NonNullable<Json>
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      webauthn_credentials: {
        Row: {
          created_at: string
          credential_id: string
          id: string
          label: string | null
          last_used_at: string | null
          public_key: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          credential_id: string
          id?: string
          label?: string | null
          last_used_at?: string | null
          public_key: string
          user_id: string
        }
        Update: {
          created_at?: string
          credential_id?: string
          id?: string
          label?: string | null
          last_used_at?: string | null
          public_key?: string
          user_id?: string
        }
        Relationships: []
      }
      work_auth_challenges: {
        Row: {
          challenge: string
          created_at: string
          expires_at: string
          id: string
          purpose: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          challenge: string
          created_at?: string
          expires_at: string
          id?: string
          purpose: string
          user_id: string
        }
        Update: {
          challenge?: string
          created_at?: string
          expires_at?: string
          id?: string
          purpose?: string
          user_id?: string
        }
        Relationships: []
      }
      work_manual_card_txns: {
        Row: {
          amount: number | null
          created_at: string
          egp: number | null
          id: string
          merchant: string
          pan4: string | null
          quantity: number | null
          shift_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          created_at?: string
          egp?: number | null
          id?: string
          merchant?: string
          pan4?: string | null
          quantity?: number | null
          shift_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          amount?: number | null
          created_at?: string
          egp?: number | null
          id?: string
          merchant?: string
          pan4?: string | null
          quantity?: number | null
          shift_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "work_manual_card_txns_shift_id_fkey"
            columns: ["shift_id"]
            isOneToOne: false
            referencedRelation: "work_shifts"
            referencedColumns: ["id"]
          },
        ]
      }
      work_manual_txns: {
        Row: {
          amount: number | null
          amount_saved_at: string | null
          card: string
          created_at: string
          details: string | null
          details_saved_at: string | null
          id: string
          shift_id: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          amount_saved_at?: string | null
          card: string
          created_at?: string
          details?: string | null
          details_saved_at?: string | null
          id?: string
          shift_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          amount?: number | null
          amount_saved_at?: string | null
          card?: string
          created_at?: string
          details?: string | null
          details_saved_at?: string | null
          id?: string
          shift_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "work_manual_txns_shift_id_fkey"
            columns: ["shift_id"]
            isOneToOne: false
            referencedRelation: "work_shifts"
            referencedColumns: ["id"]
          },
        ]
      }
      work_p2p_audit: {
        Row: {
          action: string
          actor_id: string
          created_at: string
          detail: NonNullable<Json>
          id: string
          ledger_id: string | null
          shift_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id: string
          created_at?: string
          detail?: NonNullable<Json>
          id?: string
          ledger_id?: string | null
          shift_id: string
        }
        Update: {
          action?: string
          actor_id?: string
          created_at?: string
          detail?: NonNullable<Json>
          id?: string
          ledger_id?: string | null
          shift_id?: string
        }
        Relationships: []
      }
      work_p2p_hidden_shifts: {
        Row: {
          changed_at: string
          hidden: boolean
          shift_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          changed_at?: string
          hidden?: boolean
          shift_id: string
          user_id: string
        }
        Update: {
          changed_at?: string
          hidden?: boolean
          shift_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "work_p2p_hidden_shifts_shift_id_fkey"
            columns: ["shift_id"]
            isOneToOne: false
            referencedRelation: "work_shifts"
            referencedColumns: ["id"]
          },
        ]
      }
      work_p2p_order_images: {
        Row: {
          byte_size: number
          content_type: string
          file_name: string
          id: string
          ledger_id: string
          object_path: string
          uploaded_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          byte_size: number
          content_type: string
          file_name: string
          id?: string
          ledger_id: string
          object_path: string
          uploaded_at?: string
          user_id: string
        }
        Update: {
          byte_size?: number
          content_type?: string
          file_name?: string
          id?: string
          ledger_id?: string
          object_path?: string
          uploaded_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "work_p2p_order_images_ledger_id_fkey"
            columns: ["ledger_id"]
            isOneToOne: false
            referencedRelation: "bybit_ledger"
            referencedColumns: ["id"]
          },
        ]
      }
      work_p2p_shift_links: {
        Row: {
          id: string
          ledger_id: string
          linked_at: string
          linked_by: string
          shift_ended_at: string | null
          shift_id: string | null
          shift_started_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          ledger_id: string
          linked_at?: string
          linked_by: string
          shift_ended_at?: string | null
          shift_id?: string | null
          shift_started_at: string
          user_id: string
        }
        Update: {
          id?: string
          ledger_id?: string
          linked_at?: string
          linked_by?: string
          shift_ended_at?: string | null
          shift_id?: string | null
          shift_started_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "work_p2p_shift_links_ledger_id_fkey"
            columns: ["ledger_id"]
            isOneToOne: false
            referencedRelation: "bybit_ledger"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_p2p_shift_links_shift_id_fkey"
            columns: ["shift_id"]
            isOneToOne: false
            referencedRelation: "work_shifts"
            referencedColumns: ["id"]
          },
        ]
      }
      work_pins: {
        Row: {
          created_at: string
          fail_count: number
          locked_until: string | null
          pin_hash: string
          pin_salt: string
          set_by: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          fail_count?: number
          locked_until?: string | null
          pin_hash: string
          pin_salt: string
          set_by?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          fail_count?: number
          locked_until?: string | null
          pin_hash?: string
          pin_salt?: string
          set_by?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      work_shifts: {
        Row: {
          archived_at: string | null
          created_at: string
          ended_at: string | null
          ended_reason: string | null
          id: string
          link_group: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          started_at: string
          user_id: string
          verified_device: boolean
          verified_face: boolean
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          created_at?: string
          ended_at?: string | null
          ended_reason?: string | null
          id?: string
          link_group?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          started_at?: string
          user_id: string
          verified_device?: boolean
          verified_face?: boolean
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          ended_at?: string | null
          ended_reason?: string | null
          id?: string
          link_group?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          started_at?: string
          user_id?: string
          verified_device?: boolean
          verified_face?: boolean
        }
        Relationships: []
      }
      work_transfer_notes: {
        Row: {
          created_at: string
          ledger_id: string
          note: string
          saved_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          ledger_id: string
          note: string
          saved_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          ledger_id?: string
          note?: string
          saved_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "work_transfer_notes_ledger_id_fkey"
            columns: ["ledger_id"]
            isOneToOne: true
            referencedRelation: "bybit_ledger"
            referencedColumns: ["id"]
          },
        ]
      }
      work_txn_assignments: {
        Row: {
          assign_mode: string
          assigned_at: string
          assigned_by: string | null
          id: string
          kind: string
          ledger_id: string
          occurred_at: string
          shift_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          assign_mode?: string
          assigned_at?: string
          assigned_by?: string | null
          id?: string
          kind: string
          ledger_id: string
          occurred_at: string
          shift_id?: string | null
          user_id: string
        }
        Update: {
          assign_mode?: string
          assigned_at?: string
          assigned_by?: string | null
          id?: string
          kind?: string
          ledger_id?: string
          occurred_at?: string
          shift_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "work_txn_assignments_ledger_id_fkey"
            columns: ["ledger_id"]
            isOneToOne: true
            referencedRelation: "bybit_ledger"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_txn_assignments_shift_id_fkey"
            columns: ["shift_id"]
            isOneToOne: false
            referencedRelation: "work_shifts"
            referencedColumns: ["id"]
          },
        ]
      }
      work_txn_entries: {
        Row: {
          created_at: string
          egp: number | null
          egp_at: string | null
          ledger_id: string
          quantity: number | null
          quantity_at: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          egp?: number | null
          egp_at?: string | null
          ledger_id: string
          quantity?: number | null
          quantity_at?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          egp?: number | null
          egp_at?: string | null
          ledger_id?: string
          quantity?: number | null
          quantity_at?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "work_txn_entries_ledger_id_fkey"
            columns: ["ledger_id"]
            isOneToOne: true
            referencedRelation: "bybit_ledger"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      payment_methods_public: {
        Row: {
          country_code: string | null
          display_type: string | null
          icon: string | null
          id: string | null
          name: string | null
          sort_order: number | null
          type: string | null
        }
        ComputedFields: never
        Insert: {
          country_code?: string | null
          display_type?: string | null
          icon?: string | null
          id?: string | null
          name?: string | null
          sort_order?: number | null
          type?: string | null
        }
        Update: {
          country_code?: string | null
          display_type?: string | null
          icon?: string | null
          id?: string | null
          name?: string | null
          sort_order?: number | null
          type?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payment_methods_country_code_fkey"
            columns: ["country_code"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["code"]
          },
        ]
      }
      work_p2p_effective_links: {
        Row: {
          ended_at: string | null
          id: string | null
          ledger_id: string | null
          legacy_group: string | null
          linked_at: string | null
          linked_by: string | null
          shift_id: string | null
          source: string | null
          started_at: string | null
          user_id: string | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      admin_allow_signup: { Args: { p_email: string }; Returns: boolean }
      agent_claim_pairing: { Args: { p_code: string }; Returns: Json }
      agent_create_enroll_code: {
        Args: { p_employee_name?: string; p_note?: string; p_user_id?: string }
        Returns: string
      }
      agent_exchange_signals: {
        Args: { p_device_id: string; p_outgoing?: Json; p_secret: string }
        Returns: Json
      }
      agent_heartbeat: {
        Args: { p_device_id: string; p_secret: string; p_version?: string }
        Returns: boolean
      }
      agent_pair_request: {
        Args: {
          p_device_id: string
          p_device_label: string
          p_employee_name: string
          p_os: string
          p_secret: string
        }
        Returns: string
      }
      agent_register: {
        Args: {
          p_device_id: string
          p_device_label?: string
          p_employee_name?: string
          p_enroll_code?: string
          p_os?: string
          p_secret: string
          p_version?: string
        }
        Returns: boolean
      }
      bybit_account_get_keys: {
        Args: { p_account_id: string }
        Returns: {
          api_key: string
          api_secret: string
        }[]
      }
      bybit_account_set_keys: {
        Args: {
          p_account_id: string
          p_by: string
          p_key: string
          p_secret: string
        }
        Returns: boolean
      }
      bybit_affected_events: {
        Args: { p_account: string; p_ids: string[] }
        Returns: string[]
      }
      bybit_ingest_confirmed: {
        Args: { p_account: string; p_rows: Json }
        Returns: number
      }
      bybit_reconcile_account: {
        Args: { p_account: string }
        Returns: undefined
      }
      bybit_reconcile_dirty: {
        Args: { p_account: string; p_ids: string[] }
        Returns: undefined
      }
      bybit_resolve_case: {
        Args: {
          p_account: string
          p_event: string
          p_expected: string[]
          p_source?: string
          p_target: string
        }
        Returns: undefined
      }
      bybit_trusted_manual: {
        Args: {
          a: Omit<
            Database["public"]["Tables"]["bybit_card_txns"]["Row"],
            Database["public"]["Tables"]["bybit_card_txns"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      consume_public_rate_limit: {
        Args: { p_bucket: string; p_limit: number; p_window_seconds: number }
        Returns: boolean
      }
      delete_bybit_account: { Args: { p_account_id: string }; Returns: boolean }
      gen_order_code: { Args: Record<PropertyKey, never>; Returns: string }
      integration_clear_bybit: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      integration_get_bybit: {
        Args: Record<PropertyKey, never>
        Returns: {
          api_key: string
          api_secret: string
        }[]
      }
      integration_set_bybit: {
        Args: { p_by: string; p_key: string; p_secret: string }
        Returns: boolean
      }
      list_payment_methods_public: {
        Args: { p_country_code?: string }
        Returns: {
          country_code: string
          icon: string
          id: string
          name: string
          sort_order: number
          type: string
        }[]
      }
      mail_is_staff: { Args: { _uid: string }; Returns: boolean }
      payment_method_details: {
        Args: { p_id: string }
        Returns: {
          account_label: string
          account_name: string
          account_name_label: string
          account_number: string
          display_type: string
          id: string
          instructions: string
          name: string
          network_icon: string
          show_account_name: boolean
          show_amount: boolean
          show_instructions: boolean
          type: string
        }[]
      }
      prune_bybit_card_txns: {
        Args: { p_delete?: number; p_max?: number }
        Returns: number
      }
      staff_chat_blocked: { Args: { p_user: string }; Returns: boolean }
      staff_chat_can_read_work: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      staff_chat_comment_ack: {
        Args: { p_ack?: boolean; p_comment: string; p_message: string }
        Returns: Json
      }
      staff_chat_comment_reserve: {
        Args: { p_mime: string; p_name: string; p_size: number }
        Returns: Json
      }
      staff_chat_comment_send: {
        Args: { p_attachments: string[]; p_body: string; p_message: string }
        Returns: Json
      }
      staff_chat_comment_send_v2: {
        Args: {
          p_attachments: string[]
          p_body: string
          p_everyone?: boolean
          p_mandatory?: boolean
          p_mandatory_mentions?: string[]
          p_mentions?: string[]
          p_message: string
        }
        Returns: Json
      }
      staff_chat_comments_read: {
        Args: { p_after?: string; p_after_id?: string; p_message: string }
        Returns: Json
      }
      staff_chat_comments_read_v2: {
        Args: {
          p_after?: string
          p_after_id?: string
          p_id?: string
          p_message: string
        }
        Returns: Json
      }
      staff_chat_mutate: {
        Args: { p_action: string; p_data?: Json }
        Returns: Json
      }
      staff_chat_read: {
        Args: { p_before?: string; p_before_id?: string; p_id?: string }
        Returns: Json
      }
      staff_chat_status: { Args: Record<PropertyKey, never>; Returns: Json }
      staff_chat_status_v2: { Args: Record<PropertyKey, never>; Returns: Json }
      staff_chat_upload_ready: {
        Args: { p_id: string; p_user: string }
        Returns: undefined
      }
      tiktok_account_balance_cancel: {
        Args: { p_account: string; p_generation: string; p_user: string }
        Returns: undefined
      }
      tiktok_account_balance_confirm: {
        Args: { p_account: string; p_generation: string; p_user: string }
        Returns: undefined
      }
      tiktok_account_balance_start: {
        Args: { p_account: string; p_capacity?: number; p_user: string }
        Returns: string
      }
      tiktok_browser_approve: {
        Args: {
          p_coins: number
          p_currency: string
          p_generation: string
          p_max: number
          p_order: string
          p_user: string
          p_username: string
        }
        Returns: undefined
      }
      tiktok_browser_claim: { Args: Record<PropertyKey, never>; Returns: Json }
      tiktok_browser_report: {
        Args: {
          p_claim: string
          p_data?: Json
          p_event: string
          p_generation: string
          p_id: string
        }
        Returns: Json
      }
      tiktok_browser_start: {
        Args: { p_capacity?: number; p_order: string }
        Returns: string
      }
      tiktok_finish_order_link: {
        Args: { p_account_id: string; p_state_hash: string }
        Returns: string
      }
      work_assign_txn: {
        Args: { p_ledger_id: string; p_shift_id: string }
        Returns: Json
      }
      work_claim_shift: {
        Args: { p_device: boolean; p_face: boolean }
        Returns: Json
      }
      work_claim_shift_for: { Args: { p_user: string }; Returns: Json }
      work_link_p2p_atomic: {
        Args: {
          p_actor_id: string
          p_ledger_id: string
          p_shift_id: string
          p_used_shift_ids: string[]
        }
        Returns: Json
      }
      work_link_p2p_many: {
        Args: { p_actor_id: string; p_ledger_id: string; p_shift_ids: string[] }
        Returns: Json
      }
      work_set_p2p_shift_hidden: {
        Args: { p_actor_id: string; p_hidden: boolean; p_shift_id: string }
        Returns: Json
      }
    }
    Enums: {
      app_role: "admin" | "employee" | "customer"
      order_status:
        | "pending_payment"
        | "awaiting_confirmation"
        | "confirmed"
        | "rejected"
        | "completed"
        | "cancelled"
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
    Enums: {
      app_role: ["admin", "employee", "customer"],
      order_status: [
        "pending_payment",
        "awaiting_confirmation",
        "confirmed",
        "rejected",
        "completed",
        "cancelled",
      ],
    },
  },
} as const
