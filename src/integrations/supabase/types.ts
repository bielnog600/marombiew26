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
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      admin_notifications: {
        Row: {
          active: boolean
          created_at: string
          id: string
          message: string
          priority: string
          sender_id: string
          student_id: string
          title: string
          viewed_at: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          message: string
          priority?: string
          sender_id: string
          student_id: string
          title: string
          viewed_at?: string | null
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          message?: string
          priority?: string
          sender_id?: string
          student_id?: string
          title?: string
          viewed_at?: string | null
        }
        Relationships: []
      }
      ai_model_prices: {
        Row: {
          cache_read_per_mtok: number | null
          cache_write_per_mtok: number | null
          created_at: string
          id: string
          input_per_mtok: number
          long_cache_read_per_mtok: number | null
          long_cache_write_per_mtok: number | null
          long_context_threshold: number | null
          long_input_per_mtok: number | null
          long_output_per_mtok: number | null
          model: string
          notes: string
          output_per_mtok: number
          per_1k_chars: number | null
          provider: string
          source_url: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cache_read_per_mtok?: number | null
          cache_write_per_mtok?: number | null
          created_at?: string
          id?: string
          input_per_mtok?: number
          long_cache_read_per_mtok?: number | null
          long_cache_write_per_mtok?: number | null
          long_context_threshold?: number | null
          long_input_per_mtok?: number | null
          long_output_per_mtok?: number | null
          model: string
          notes?: string
          output_per_mtok?: number
          per_1k_chars?: number | null
          provider: string
          source_url?: string | null
          updated_at?: string
        }
        Update: {
          cache_read_per_mtok?: number | null
          cache_write_per_mtok?: number | null
          created_at?: string
          id?: string
          input_per_mtok?: number
          long_cache_read_per_mtok?: number | null
          long_cache_write_per_mtok?: number | null
          long_context_threshold?: number | null
          long_input_per_mtok?: number | null
          long_output_per_mtok?: number | null
          model?: string
          notes?: string
          output_per_mtok?: number
          per_1k_chars?: number | null
          provider?: string
          source_url?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      ai_plans: {
        Row: {
          block_end_date: string | null
          block_number: number | null
          block_start_date: string | null
          block_total: number | null
          block_type: string | null
          content_revision: number
          conteudo: string
          conteudo_json: Json | null
          created_at: string
          cycle_days: number
          cycle_status: string
          diet_strategy: string | null
          draft_analysis_id: string | null
          draft_reason: string | null
          draft_source: string | null
          fase: string
          fase_inicio_data: string | null
          generation_intent: string | null
          has_new_checkin: boolean | null
          id: string
          is_draft: boolean
          last_analysis_at: string | null
          last_migration_attempt: string | null
          low_cost_last_review_at: string | null
          low_cost_next_review_at: string | null
          low_cost_review_interval_days: number
          macrocycle_weeks: number | null
          main_exercises_count: number | null
          migration_error: string | null
          migration_status: string | null
          mobility_count: number | null
          next_block_type: string | null
          parent_plan_id: string | null
          pending_checkin: boolean | null
          periodization_model: string | null
          periodization_reason: string | null
          periodization_snapshot: Json | null
          protocols: Json | null
          published_at: string | null
          published_by: string | null
          renewal_mode: string
          strategy_source: string | null
          student_id: string
          supplementation: Json | null
          tipo: string
          titulo: string
          version: number
          viability_breakdown: Json | null
          viability_score: number | null
          whatsapp_notified_at: string | null
          whatsapp_notified_count: number
        }
        ComputedFields: never
        Insert: {
          block_end_date?: string | null
          block_number?: number | null
          block_start_date?: string | null
          block_total?: number | null
          block_type?: string | null
          content_revision?: number
          conteudo?: string
          conteudo_json?: Json | null
          created_at?: string
          cycle_days?: number
          cycle_status?: string
          diet_strategy?: string | null
          draft_analysis_id?: string | null
          draft_reason?: string | null
          draft_source?: string | null
          fase?: string
          fase_inicio_data?: string | null
          generation_intent?: string | null
          has_new_checkin?: boolean | null
          id?: string
          is_draft?: boolean
          last_analysis_at?: string | null
          last_migration_attempt?: string | null
          low_cost_last_review_at?: string | null
          low_cost_next_review_at?: string | null
          low_cost_review_interval_days?: number
          macrocycle_weeks?: number | null
          main_exercises_count?: number | null
          migration_error?: string | null
          migration_status?: string | null
          mobility_count?: number | null
          next_block_type?: string | null
          parent_plan_id?: string | null
          pending_checkin?: boolean | null
          periodization_model?: string | null
          periodization_reason?: string | null
          periodization_snapshot?: Json | null
          protocols?: Json | null
          published_at?: string | null
          published_by?: string | null
          renewal_mode?: string
          strategy_source?: string | null
          student_id: string
          supplementation?: Json | null
          tipo?: string
          titulo?: string
          version?: number
          viability_breakdown?: Json | null
          viability_score?: number | null
          whatsapp_notified_at?: string | null
          whatsapp_notified_count?: number
        }
        Update: {
          block_end_date?: string | null
          block_number?: number | null
          block_start_date?: string | null
          block_total?: number | null
          block_type?: string | null
          content_revision?: number
          conteudo?: string
          conteudo_json?: Json | null
          created_at?: string
          cycle_days?: number
          cycle_status?: string
          diet_strategy?: string | null
          draft_analysis_id?: string | null
          draft_reason?: string | null
          draft_source?: string | null
          fase?: string
          fase_inicio_data?: string | null
          generation_intent?: string | null
          has_new_checkin?: boolean | null
          id?: string
          is_draft?: boolean
          last_analysis_at?: string | null
          last_migration_attempt?: string | null
          low_cost_last_review_at?: string | null
          low_cost_next_review_at?: string | null
          low_cost_review_interval_days?: number
          macrocycle_weeks?: number | null
          main_exercises_count?: number | null
          migration_error?: string | null
          migration_status?: string | null
          mobility_count?: number | null
          next_block_type?: string | null
          parent_plan_id?: string | null
          pending_checkin?: boolean | null
          periodization_model?: string | null
          periodization_reason?: string | null
          periodization_snapshot?: Json | null
          protocols?: Json | null
          published_at?: string | null
          published_by?: string | null
          renewal_mode?: string
          strategy_source?: string | null
          student_id?: string
          supplementation?: Json | null
          tipo?: string
          titulo?: string
          version?: number
          viability_breakdown?: Json | null
          viability_score?: number | null
          whatsapp_notified_at?: string | null
          whatsapp_notified_count?: number
        }
        Relationships: []
      }
      ai_usage_logs: {
        Row: {
          actor_id: string | null
          actor_role: string
          cache_read_tokens: number
          cache_write_tokens: number
          characters: number
          cost_usd: number | null
          created_at: string
          duration_ms: number | null
          error: string | null
          feature: string
          function_name: string
          id: string
          image_count: number
          input_tokens: number
          model: string
          ok: boolean
          output_tokens: number
          price_found: boolean
          provider: string
          request_id: string | null
          student_id: string | null
          target_student_id: string | null
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          actor_role?: string
          cache_read_tokens?: number
          cache_write_tokens?: number
          characters?: number
          cost_usd?: number | null
          created_at?: string
          duration_ms?: number | null
          error?: string | null
          feature: string
          function_name?: string
          id?: string
          image_count?: number
          input_tokens?: number
          model?: string
          ok?: boolean
          output_tokens?: number
          price_found?: boolean
          provider: string
          request_id?: string | null
          student_id?: string | null
          target_student_id?: string | null
        }
        Update: {
          actor_id?: string | null
          actor_role?: string
          cache_read_tokens?: number
          cache_write_tokens?: number
          characters?: number
          cost_usd?: number | null
          created_at?: string
          duration_ms?: number | null
          error?: string | null
          feature?: string
          function_name?: string
          id?: string
          image_count?: number
          input_tokens?: number
          model?: string
          ok?: boolean
          output_tokens?: number
          price_found?: boolean
          provider?: string
          request_id?: string | null
          student_id?: string | null
          target_student_id?: string | null
        }
        Relationships: []
      }
      anamnese: {
        Row: {
          alcool: string | null
          assessment_id: string
          cirurgias: string | null
          dores: string | null
          historico_saude: string | null
          id: string
          medicacao: string | null
          rotina: string | null
          sono: string | null
          stress: string | null
          suplementos: string | null
          tabagismo: boolean | null
          treino_atual: string | null
        }
        ComputedFields: never
        Insert: {
          alcool?: string | null
          assessment_id: string
          cirurgias?: string | null
          dores?: string | null
          historico_saude?: string | null
          id?: string
          medicacao?: string | null
          rotina?: string | null
          sono?: string | null
          stress?: string | null
          suplementos?: string | null
          tabagismo?: boolean | null
          treino_atual?: string | null
        }
        Update: {
          alcool?: string | null
          assessment_id?: string
          cirurgias?: string | null
          dores?: string | null
          historico_saude?: string | null
          id?: string
          medicacao?: string | null
          rotina?: string | null
          sono?: string | null
          stress?: string | null
          suplementos?: string | null
          tabagismo?: boolean | null
          treino_atual?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "anamnese_assessment_id_fkey"
            columns: ["assessment_id"]
            isOneToOne: true
            referencedRelation: "assessments"
            referencedColumns: ["id"]
          },
        ]
      }
      anthropometrics: {
        Row: {
          abdomen: number | null
          altura: number | null
          antebraco: number | null
          antebraco_esquerdo: number | null
          assessment_id: string
          biceps_contraido_direito: number | null
          biceps_contraido_esquerdo: number | null
          braco_direito: number | null
          braco_esquerdo: number | null
          cintura: number | null
          coxa_direita: number | null
          coxa_esquerda: number | null
          id: string
          imc: number | null
          ombro: number | null
          panturrilha_direita: number | null
          panturrilha_esquerda: number | null
          pescoco: number | null
          peso: number | null
          quadril: number | null
          rcq: number | null
          torax: number | null
        }
        ComputedFields: never
        Insert: {
          abdomen?: number | null
          altura?: number | null
          antebraco?: number | null
          antebraco_esquerdo?: number | null
          assessment_id: string
          biceps_contraido_direito?: number | null
          biceps_contraido_esquerdo?: number | null
          braco_direito?: number | null
          braco_esquerdo?: number | null
          cintura?: number | null
          coxa_direita?: number | null
          coxa_esquerda?: number | null
          id?: string
          imc?: number | null
          ombro?: number | null
          panturrilha_direita?: number | null
          panturrilha_esquerda?: number | null
          pescoco?: number | null
          peso?: number | null
          quadril?: number | null
          rcq?: number | null
          torax?: number | null
        }
        Update: {
          abdomen?: number | null
          altura?: number | null
          antebraco?: number | null
          antebraco_esquerdo?: number | null
          assessment_id?: string
          biceps_contraido_direito?: number | null
          biceps_contraido_esquerdo?: number | null
          braco_direito?: number | null
          braco_esquerdo?: number | null
          cintura?: number | null
          coxa_direita?: number | null
          coxa_esquerda?: number | null
          id?: string
          imc?: number | null
          ombro?: number | null
          panturrilha_direita?: number | null
          panturrilha_esquerda?: number | null
          pescoco?: number | null
          peso?: number | null
          quadril?: number | null
          rcq?: number | null
          torax?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "anthropometrics_assessment_id_fkey"
            columns: ["assessment_id"]
            isOneToOne: true
            referencedRelation: "assessments"
            referencedColumns: ["id"]
          },
        ]
      }
      app_settings: {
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
      assessment_3d_scans: {
        Row: {
          assessment_id: string | null
          consent_at: string
          consent_by: string
          consent_given: boolean
          created_at: string
          file_bytes: number
          file_name: string
          format: string
          height_cm: number | null
          id: string
          imported_by: string
          measurements: NonNullable<Json>
          original_height_cm: number | null
          settings: NonNullable<Json>
          storage_path: string
          student_id: string
        }
        ComputedFields: never
        Insert: {
          assessment_id?: string | null
          consent_at?: string
          consent_by?: string
          consent_given: boolean
          created_at?: string
          file_bytes: number
          file_name: string
          format: string
          height_cm?: number | null
          id?: string
          imported_by?: string
          measurements?: NonNullable<Json>
          original_height_cm?: number | null
          settings?: NonNullable<Json>
          storage_path: string
          student_id: string
        }
        Update: {
          assessment_id?: string | null
          consent_at?: string
          consent_by?: string
          consent_given?: boolean
          created_at?: string
          file_bytes?: number
          file_name?: string
          format?: string
          height_cm?: number | null
          id?: string
          imported_by?: string
          measurements?: NonNullable<Json>
          original_height_cm?: number | null
          settings?: NonNullable<Json>
          storage_path?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "assessment_3d_scans_assessment_id_fkey"
            columns: ["assessment_id"]
            isOneToOne: false
            referencedRelation: "assessments"
            referencedColumns: ["id"]
          },
        ]
      }
      assessment_bodycomp_analysis: {
        Row: {
          assessment_id: string
          compatibility: string | null
          created_at: string
          femur_breadth_cm: number | null
          humerus_breadth_cm: number | null
          id: string
          measurement_quality: Json | null
          population_context: string | null
          previous_protocol: string | null
          protocol_changed: boolean
          protocol_comparison: Json | null
          recommended_protocol: string | null
          selected_manually: boolean
          selected_protocol: string | null
          skinfold_sums: Json | null
          somatotype: Json | null
          training_profile: string | null
        }
        ComputedFields: never
        Insert: {
          assessment_id: string
          compatibility?: string | null
          created_at?: string
          femur_breadth_cm?: number | null
          humerus_breadth_cm?: number | null
          id?: string
          measurement_quality?: Json | null
          population_context?: string | null
          previous_protocol?: string | null
          protocol_changed?: boolean
          protocol_comparison?: Json | null
          recommended_protocol?: string | null
          selected_manually?: boolean
          selected_protocol?: string | null
          skinfold_sums?: Json | null
          somatotype?: Json | null
          training_profile?: string | null
        }
        Update: {
          assessment_id?: string
          compatibility?: string | null
          created_at?: string
          femur_breadth_cm?: number | null
          humerus_breadth_cm?: number | null
          id?: string
          measurement_quality?: Json | null
          population_context?: string | null
          previous_protocol?: string | null
          protocol_changed?: boolean
          protocol_comparison?: Json | null
          recommended_protocol?: string | null
          selected_manually?: boolean
          selected_protocol?: string | null
          skinfold_sums?: Json | null
          somatotype?: Json | null
          training_profile?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "assessment_bodycomp_analysis_assessment_id_fkey"
            columns: ["assessment_id"]
            isOneToOne: true
            referencedRelation: "assessments"
            referencedColumns: ["id"]
          },
        ]
      }
      assessment_photos: {
        Row: {
          assessment_id: string
          created_at: string
          id: string
          tipo: string | null
          url: string
        }
        ComputedFields: never
        Insert: {
          assessment_id: string
          created_at?: string
          id?: string
          tipo?: string | null
          url: string
        }
        Update: {
          assessment_id?: string
          created_at?: string
          id?: string
          tipo?: string | null
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "assessment_photos_assessment_id_fkey"
            columns: ["assessment_id"]
            isOneToOne: false
            referencedRelation: "assessments"
            referencedColumns: ["id"]
          },
        ]
      }
      assessments: {
        Row: {
          avaliador_id: string
          created_at: string
          id: string
          notas_gerais: string | null
          student_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avaliador_id: string
          created_at?: string
          id?: string
          notas_gerais?: string | null
          student_id: string
          updated_at?: string
        }
        Update: {
          avaliador_id?: string
          created_at?: string
          id?: string
          notas_gerais?: string | null
          student_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      behavioral_alerts: {
        Row: {
          alert_key: string
          category: string
          created_at: string
          description: string | null
          id: string
          priority: string
          resolved_at: string | null
          status: string
          student_id: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alert_key: string
          category?: string
          created_at?: string
          description?: string | null
          id?: string
          priority?: string
          resolved_at?: string | null
          status?: string
          student_id: string
          title: string
          updated_at?: string
        }
        Update: {
          alert_key?: string
          category?: string
          created_at?: string
          description?: string | null
          id?: string
          priority?: string
          resolved_at?: string | null
          status?: string
          student_id?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      calendar_event_students: {
        Row: {
          attendance_status: Database["public"]["Enums"]["calendar_attendance_status"]
          cancellation_reason: string | null
          cancelled_at: string | null
          confirmed_at: string | null
          created_at: string
          event_id: string
          id: string
          student_id: string
        }
        ComputedFields: never
        Insert: {
          attendance_status?: Database["public"]["Enums"]["calendar_attendance_status"]
          cancellation_reason?: string | null
          cancelled_at?: string | null
          confirmed_at?: string | null
          created_at?: string
          event_id: string
          id?: string
          student_id: string
        }
        Update: {
          attendance_status?: Database["public"]["Enums"]["calendar_attendance_status"]
          cancellation_reason?: string | null
          cancelled_at?: string | null
          confirmed_at?: string | null
          created_at?: string
          event_id?: string
          id?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "calendar_event_students_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "calendar_events"
            referencedColumns: ["id"]
          },
        ]
      }
      calendar_events: {
        Row: {
          admin_id: string
          created_at: string
          end_datetime: string
          event_type: Database["public"]["Enums"]["calendar_event_type"]
          id: string
          is_recurring: boolean
          location: string | null
          notes: string | null
          recurrence_group_id: string | null
          recurrence_rule: string | null
          start_datetime: string
          status: Database["public"]["Enums"]["calendar_event_status"]
          timezone: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          admin_id: string
          created_at?: string
          end_datetime: string
          event_type?: Database["public"]["Enums"]["calendar_event_type"]
          id?: string
          is_recurring?: boolean
          location?: string | null
          notes?: string | null
          recurrence_group_id?: string | null
          recurrence_rule?: string | null
          start_datetime: string
          status?: Database["public"]["Enums"]["calendar_event_status"]
          timezone?: string
          title?: string
          updated_at?: string
        }
        Update: {
          admin_id?: string
          created_at?: string
          end_datetime?: string
          event_type?: Database["public"]["Enums"]["calendar_event_type"]
          id?: string
          is_recurring?: boolean
          location?: string | null
          notes?: string | null
          recurrence_group_id?: string | null
          recurrence_rule?: string | null
          start_datetime?: string
          status?: Database["public"]["Enums"]["calendar_event_status"]
          timezone?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      calendar_notification_settings: {
        Row: {
          admin_id: string
          created_at: string
          custom_admin_15min_message: string | null
          custom_admin_day_before_message: string | null
          custom_student_15min_message: string | null
          custom_student_day_before_message: string | null
          day_before_time: string
          enable_15min_before_admin: boolean
          enable_15min_before_student: boolean
          enable_day_before_admin: boolean
          enable_day_before_student: boolean
          enable_schedule_notifications: boolean
          id: string
          notify_on_student_cancel: boolean
          notify_on_student_confirm: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          admin_id: string
          created_at?: string
          custom_admin_15min_message?: string | null
          custom_admin_day_before_message?: string | null
          custom_student_15min_message?: string | null
          custom_student_day_before_message?: string | null
          day_before_time?: string
          enable_15min_before_admin?: boolean
          enable_15min_before_student?: boolean
          enable_day_before_admin?: boolean
          enable_day_before_student?: boolean
          enable_schedule_notifications?: boolean
          id?: string
          notify_on_student_cancel?: boolean
          notify_on_student_confirm?: boolean
          updated_at?: string
        }
        Update: {
          admin_id?: string
          created_at?: string
          custom_admin_15min_message?: string | null
          custom_admin_day_before_message?: string | null
          custom_student_15min_message?: string | null
          custom_student_day_before_message?: string | null
          day_before_time?: string
          enable_15min_before_admin?: boolean
          enable_15min_before_student?: boolean
          enable_day_before_admin?: boolean
          enable_day_before_student?: boolean
          enable_schedule_notifications?: boolean
          id?: string
          notify_on_student_cancel?: boolean
          notify_on_student_confirm?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      camera_sessions: {
        Row: {
          camera_side: string | null
          complete_reps: number
          created_at: string
          depth_level: string | null
          duration_seconds: number
          ended_at: string
          errors: NonNullable<Json>
          exercise_name: string
          exercise_rule: string | null
          id: string
          incomplete_reps: number
          reps_descida_rapida: number
          started_at: string
          student_id: string
          tempo_medio_descida: number | null
          total_reps: number
        }
        ComputedFields: never
        Insert: {
          camera_side?: string | null
          complete_reps?: number
          created_at?: string
          depth_level?: string | null
          duration_seconds?: number
          ended_at?: string
          errors?: NonNullable<Json>
          exercise_name: string
          exercise_rule?: string | null
          id?: string
          incomplete_reps?: number
          reps_descida_rapida?: number
          started_at?: string
          student_id: string
          tempo_medio_descida?: number | null
          total_reps?: number
        }
        Update: {
          camera_side?: string | null
          complete_reps?: number
          created_at?: string
          depth_level?: string | null
          duration_seconds?: number
          ended_at?: string
          errors?: NonNullable<Json>
          exercise_name?: string
          exercise_rule?: string | null
          id?: string
          incomplete_reps?: number
          reps_descida_rapida?: number
          started_at?: string
          student_id?: string
          tempo_medio_descida?: number | null
          total_reps?: number
        }
        Relationships: []
      }
      cardio_sessions: {
        Row: {
          average_heart_rate: number | null
          completed_at: string | null
          completed_blocks: number
          created_at: string
          distance_km: number | null
          duration_seconds: number
          estimated_calories: number | null
          id: string
          max_heart_rate: number | null
          modality: string | null
          notes: string | null
          plan_id: string | null
          protocol_id: string | null
          protocol_index: number | null
          protocol_name: string | null
          rating: number | null
          rpe: number | null
          session_state: NonNullable<Json>
          started_at: string
          status: string
          student_id: string
          total_blocks: number
          total_pause_ms: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          average_heart_rate?: number | null
          completed_at?: string | null
          completed_blocks?: number
          created_at?: string
          distance_km?: number | null
          duration_seconds?: number
          estimated_calories?: number | null
          id: string
          max_heart_rate?: number | null
          modality?: string | null
          notes?: string | null
          plan_id?: string | null
          protocol_id?: string | null
          protocol_index?: number | null
          protocol_name?: string | null
          rating?: number | null
          rpe?: number | null
          session_state?: NonNullable<Json>
          started_at: string
          status?: string
          student_id: string
          total_blocks?: number
          total_pause_ms?: number
          updated_at?: string
        }
        Update: {
          average_heart_rate?: number | null
          completed_at?: string | null
          completed_blocks?: number
          created_at?: string
          distance_km?: number | null
          duration_seconds?: number
          estimated_calories?: number | null
          id?: string
          max_heart_rate?: number | null
          modality?: string | null
          notes?: string | null
          plan_id?: string | null
          protocol_id?: string | null
          protocol_index?: number | null
          protocol_name?: string | null
          rating?: number | null
          rpe?: number | null
          session_state?: NonNullable<Json>
          started_at?: string
          status?: string
          student_id?: string
          total_blocks?: number
          total_pause_ms?: number
          updated_at?: string
        }
        Relationships: []
      }
      class_credits_log: {
        Row: {
          action_type: Database["public"]["Enums"]["credit_action_type"]
          balance_after: number
          balance_before: number
          calendar_event_id: string | null
          created_at: string
          created_by: string
          id: string
          occurred_at: string
          package_id: string
          quantity: number
          reason: string | null
          student_id: string
        }
        ComputedFields: never
        Insert: {
          action_type: Database["public"]["Enums"]["credit_action_type"]
          balance_after?: number
          balance_before?: number
          calendar_event_id?: string | null
          created_at?: string
          created_by: string
          id?: string
          occurred_at?: string
          package_id: string
          quantity?: number
          reason?: string | null
          student_id: string
        }
        Update: {
          action_type?: Database["public"]["Enums"]["credit_action_type"]
          balance_after?: number
          balance_before?: number
          calendar_event_id?: string | null
          created_at?: string
          created_by?: string
          id?: string
          occurred_at?: string
          package_id?: string
          quantity?: number
          reason?: string | null
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "class_credits_log_package_id_fkey"
            columns: ["package_id"]
            isOneToOne: false
            referencedRelation: "class_packages"
            referencedColumns: ["id"]
          },
        ]
      }
      class_packages: {
        Row: {
          admin_id: string
          created_at: string
          currency: string
          expiry_date: string | null
          id: string
          notes: string | null
          package_name: string
          payment_date: string | null
          payment_id: string | null
          payment_method: string | null
          payment_status: string | null
          price_per_class: number | null
          remaining_classes: number
          start_date: string
          status: Database["public"]["Enums"]["package_status"]
          student_id: string
          total_amount: number
          total_classes: number
          updated_at: string
          used_classes: number
        }
        ComputedFields: never
        Insert: {
          admin_id: string
          created_at?: string
          currency?: string
          expiry_date?: string | null
          id?: string
          notes?: string | null
          package_name?: string
          payment_date?: string | null
          payment_id?: string | null
          payment_method?: string | null
          payment_status?: string | null
          price_per_class?: never
          remaining_classes?: number
          start_date?: string
          status?: Database["public"]["Enums"]["package_status"]
          student_id: string
          total_amount?: number
          total_classes?: number
          updated_at?: string
          used_classes?: number
        }
        Update: {
          admin_id?: string
          created_at?: string
          currency?: string
          expiry_date?: string | null
          id?: string
          notes?: string | null
          package_name?: string
          payment_date?: string | null
          payment_id?: string | null
          payment_method?: string | null
          payment_status?: string | null
          price_per_class?: never
          remaining_classes?: number
          start_date?: string
          status?: Database["public"]["Enums"]["package_status"]
          student_id?: string
          total_amount?: number
          total_classes?: number
          updated_at?: string
          used_classes?: number
        }
        Relationships: [
          {
            foreignKeyName: "class_packages_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
        ]
      }
      client_errors: {
        Row: {
          app_version: string | null
          created_at: string
          id: string
          kind: string
          language: string | null
          message: string
          online: boolean | null
          route: string | null
          stack: string | null
          standalone: boolean | null
          user_agent: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          app_version?: string | null
          created_at?: string
          id?: string
          kind?: string
          language?: string | null
          message: string
          online?: boolean | null
          route?: string | null
          stack?: string | null
          standalone?: boolean | null
          user_agent?: string | null
          user_id?: string
        }
        Update: {
          app_version?: string | null
          created_at?: string
          id?: string
          kind?: string
          language?: string | null
          message?: string
          online?: boolean | null
          route?: string | null
          stack?: string | null
          standalone?: boolean | null
          user_agent?: string | null
          user_id?: string
        }
        Relationships: []
      }
      client_sync_failures: {
        Row: {
          created_at: string
          error_code: string | null
          error_message: string | null
          id: string
          op: string
          payload: Json | null
          student_id: string
          table_name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_code?: string | null
          error_message?: string | null
          id?: string
          op: string
          payload?: Json | null
          student_id: string
          table_name: string
        }
        Update: {
          created_at?: string
          error_code?: string | null
          error_message?: string | null
          id?: string
          op?: string
          payload?: Json | null
          student_id?: string
          table_name?: string
        }
        Relationships: []
      }
      coach_voice_config: {
        Row: {
          id: boolean
          language_code: string
          model_id: string | null
          motivation_enabled: boolean
          name_phrases_enabled: boolean
          similarity_boost: number
          stability: number
          updated_at: string
          voice_id: string | null
          voice_name: string | null
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          language_code?: string
          model_id?: string | null
          motivation_enabled?: boolean
          name_phrases_enabled?: boolean
          similarity_boost?: number
          stability?: number
          updated_at?: string
          voice_id?: string | null
          voice_name?: string | null
        }
        Update: {
          id?: boolean
          language_code?: string
          model_id?: string | null
          motivation_enabled?: boolean
          name_phrases_enabled?: boolean
          similarity_boost?: number
          stability?: number
          updated_at?: string
          voice_id?: string | null
          voice_name?: string | null
        }
        Relationships: []
      }
      coach_voice_phrases: {
        Row: {
          approved_take_id: string | null
          ativo: boolean
          categoria: string
          created_at: string
          frequencia: string
          momento: string | null
          phrase_key: string
          student_id: string | null
          template_id: string | null
          texto: string
          tipo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          approved_take_id?: string | null
          ativo?: boolean
          categoria: string
          created_at?: string
          frequencia?: string
          momento?: string | null
          phrase_key: string
          student_id?: string | null
          template_id?: string | null
          texto: string
          tipo?: string
          updated_at?: string
        }
        Update: {
          approved_take_id?: string | null
          ativo?: boolean
          categoria?: string
          created_at?: string
          frequencia?: string
          momento?: string | null
          phrase_key?: string
          student_id?: string | null
          template_id?: string | null
          texto?: string
          tipo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "coach_voice_phrases_approved_take_fk"
            columns: ["approved_take_id"]
            isOneToOne: false
            referencedRelation: "coach_voice_takes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "coach_voice_phrases_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "coach_voice_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      coach_voice_takes: {
        Row: {
          approved: boolean
          created_at: string
          created_by: string | null
          file_path: string
          id: string
          model_id: string
          phrase_key: string
          settings: NonNullable<Json>
          texto: string
          voice_id: string
        }
        ComputedFields: never
        Insert: {
          approved?: boolean
          created_at?: string
          created_by?: string | null
          file_path: string
          id?: string
          model_id: string
          phrase_key: string
          settings?: NonNullable<Json>
          texto: string
          voice_id: string
        }
        Update: {
          approved?: boolean
          created_at?: string
          created_by?: string | null
          file_path?: string
          id?: string
          model_id?: string
          phrase_key?: string
          settings?: NonNullable<Json>
          texto?: string
          voice_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "coach_voice_takes_phrase_key_fkey"
            columns: ["phrase_key"]
            isOneToOne: false
            referencedRelation: "coach_voice_phrases"
            referencedColumns: ["phrase_key"]
          },
        ]
      }
      coach_voice_templates: {
        Row: {
          ativo: boolean
          created_at: string
          frequencia: string
          id: string
          momento: string
          texto: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          created_at?: string
          frequencia?: string
          id?: string
          momento: string
          texto: string
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          created_at?: string
          frequencia?: string
          id?: string
          momento?: string
          texto?: string
          updated_at?: string
        }
        Relationships: []
      }
      composition: {
        Row: {
          assessment_id: string
          id: string
          massa_gorda: number | null
          massa_magra: number | null
          observacoes: string | null
          percentual_gordura: number | null
        }
        ComputedFields: never
        Insert: {
          assessment_id: string
          id?: string
          massa_gorda?: number | null
          massa_magra?: number | null
          observacoes?: string | null
          percentual_gordura?: number | null
        }
        Update: {
          assessment_id?: string
          id?: string
          massa_gorda?: number | null
          massa_magra?: number | null
          observacoes?: string | null
          percentual_gordura?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "composition_assessment_id_fkey"
            columns: ["assessment_id"]
            isOneToOne: true
            referencedRelation: "assessments"
            referencedColumns: ["id"]
          },
        ]
      }
      daily_tracking: {
        Row: {
          created_at: string
          date: string
          id: string
          meals_completed: NonNullable<Json>
          student_id: string
          updated_at: string
          water_glasses: number
          water_ml: number | null
          workout_completed: boolean
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          date?: string
          id?: string
          meals_completed?: NonNullable<Json>
          student_id: string
          updated_at?: string
          water_glasses?: number
          water_ml?: number | null
          workout_completed?: boolean
        }
        Update: {
          created_at?: string
          date?: string
          id?: string
          meals_completed?: NonNullable<Json>
          student_id?: string
          updated_at?: string
          water_glasses?: number
          water_ml?: number | null
          workout_completed?: boolean
        }
        Relationships: []
      }
      diet_checkins: {
        Row: {
          adesao: string | null
          cintura_cm: number | null
          completed_at: string | null
          created_at: string
          decision_action: string | null
          decision_confidence: number | null
          decision_rationale: string | null
          decision_scenario: string | null
          diet_id: string | null
          digestao: string | null
          energia: string | null
          expires_at: string | null
          facilidade: string | null
          fome: string | null
          id: string
          observacoes: string | null
          performance: string | null
          peso_kg: number | null
          requested_at: string
          retencao: string | null
          saciedade: string | null
          sono: string | null
          status: string
          student_id: string
          trigger_source: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          adesao?: string | null
          cintura_cm?: number | null
          completed_at?: string | null
          created_at?: string
          decision_action?: string | null
          decision_confidence?: number | null
          decision_rationale?: string | null
          decision_scenario?: string | null
          diet_id?: string | null
          digestao?: string | null
          energia?: string | null
          expires_at?: string | null
          facilidade?: string | null
          fome?: string | null
          id?: string
          observacoes?: string | null
          performance?: string | null
          peso_kg?: number | null
          requested_at?: string
          retencao?: string | null
          saciedade?: string | null
          sono?: string | null
          status?: string
          student_id: string
          trigger_source?: string | null
          updated_at?: string
        }
        Update: {
          adesao?: string | null
          cintura_cm?: number | null
          completed_at?: string | null
          created_at?: string
          decision_action?: string | null
          decision_confidence?: number | null
          decision_rationale?: string | null
          decision_scenario?: string | null
          diet_id?: string | null
          digestao?: string | null
          energia?: string | null
          expires_at?: string | null
          facilidade?: string | null
          fome?: string | null
          id?: string
          observacoes?: string | null
          performance?: string | null
          peso_kg?: number | null
          requested_at?: string
          retencao?: string | null
          saciedade?: string | null
          sono?: string | null
          status?: string
          student_id?: string
          trigger_source?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "diet_checkins_diet_id_fkey"
            columns: ["diet_id"]
            isOneToOne: false
            referencedRelation: "ai_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      diet_decision_applications: {
        Row: {
          applied_action: string
          applied_at: string
          applied_by: string | null
          checkin_id: string
          completed_at: string | null
          confidence: number | null
          created_at: string
          failure_reason: string | null
          id: string
          notes: string | null
          rationale: string | null
          result_plan_id: string | null
          scenario: string
          status: string
          student_id: string
          suggested_action: string
          target_plan_id: string | null
        }
        ComputedFields: never
        Insert: {
          applied_action: string
          applied_at?: string
          applied_by?: string | null
          checkin_id: string
          completed_at?: string | null
          confidence?: number | null
          created_at?: string
          failure_reason?: string | null
          id?: string
          notes?: string | null
          rationale?: string | null
          result_plan_id?: string | null
          scenario: string
          status?: string
          student_id: string
          suggested_action: string
          target_plan_id?: string | null
        }
        Update: {
          applied_action?: string
          applied_at?: string
          applied_by?: string | null
          checkin_id?: string
          completed_at?: string | null
          confidence?: number | null
          created_at?: string
          failure_reason?: string | null
          id?: string
          notes?: string | null
          rationale?: string | null
          result_plan_id?: string | null
          scenario?: string
          status?: string
          student_id?: string
          suggested_action?: string
          target_plan_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "diet_decision_applications_checkin_id_fkey"
            columns: ["checkin_id"]
            isOneToOne: false
            referencedRelation: "diet_checkins"
            referencedColumns: ["id"]
          },
        ]
      }
      diet_plan_versions: {
        Row: {
          archived_at: string | null
          conteudo: string
          created_at: string
          fase: string | null
          id: string
          plan_id: string
          source: string
          student_id: string
          titulo: string
          version: number
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          conteudo: string
          created_at?: string
          fase?: string | null
          id?: string
          plan_id: string
          source?: string
          student_id: string
          titulo: string
          version: number
        }
        Update: {
          archived_at?: string | null
          conteudo?: string
          created_at?: string
          fase?: string | null
          id?: string
          plan_id?: string
          source?: string
          student_id?: string
          titulo?: string
          version?: number
        }
        Relationships: []
      }
      diet_questionnaires: {
        Row: {
          alimentos_por_refeicao: Json | null
          baixa_energia: boolean | null
          como_se_sente: string | null
          created_at: string
          dados_perfil: Json | null
          dias_treino: string | null
          dor_cabeca: boolean | null
          dores_articulares: string[] | null
          dores_observacoes: string | null
          estilo_dieta: string | null
          fase_atual: string | null
          fome_excessiva: boolean | null
          fraqueza: boolean | null
          horario_treino: string | null
          id: string
          insonia: boolean | null
          irritabilidade: boolean | null
          num_refeicoes: number | null
          observacoes: string | null
          pele_fina: boolean | null
          preferencias_alimentares: string | null
          reduziu_peso: boolean | null
          responded_at: string | null
          restricoes_alimentares: string | null
          status: string
          student_id: string
          token: string
          usa_hormonios: string | null
        }
        ComputedFields: never
        Insert: {
          alimentos_por_refeicao?: Json | null
          baixa_energia?: boolean | null
          como_se_sente?: string | null
          created_at?: string
          dados_perfil?: Json | null
          dias_treino?: string | null
          dor_cabeca?: boolean | null
          dores_articulares?: string[] | null
          dores_observacoes?: string | null
          estilo_dieta?: string | null
          fase_atual?: string | null
          fome_excessiva?: boolean | null
          fraqueza?: boolean | null
          horario_treino?: string | null
          id?: string
          insonia?: boolean | null
          irritabilidade?: boolean | null
          num_refeicoes?: number | null
          observacoes?: string | null
          pele_fina?: boolean | null
          preferencias_alimentares?: string | null
          reduziu_peso?: boolean | null
          responded_at?: string | null
          restricoes_alimentares?: string | null
          status?: string
          student_id: string
          token?: string
          usa_hormonios?: string | null
        }
        Update: {
          alimentos_por_refeicao?: Json | null
          baixa_energia?: boolean | null
          como_se_sente?: string | null
          created_at?: string
          dados_perfil?: Json | null
          dias_treino?: string | null
          dor_cabeca?: boolean | null
          dores_articulares?: string[] | null
          dores_observacoes?: string | null
          estilo_dieta?: string | null
          fase_atual?: string | null
          fome_excessiva?: boolean | null
          fraqueza?: boolean | null
          horario_treino?: string | null
          id?: string
          insonia?: boolean | null
          irritabilidade?: boolean | null
          num_refeicoes?: number | null
          observacoes?: string | null
          pele_fina?: boolean | null
          preferencias_alimentares?: string | null
          reduziu_peso?: boolean | null
          responded_at?: string | null
          restricoes_alimentares?: string | null
          status?: string
          student_id?: string
          token?: string
          usa_hormonios?: string | null
        }
        Relationships: []
      }
      diet_readjustments: {
        Row: {
          created_at: string
          energia_ok: boolean | null
          fome_excessiva: boolean | null
          ganhou_massa: boolean | null
          humor_ok: boolean | null
          id: string
          insonia: boolean | null
          intestino_ok: boolean | null
          observacoes: string | null
          perdeu_peso: boolean | null
          peso_atual: number | null
          plan_id: string
          rendimento_treino: string | null
          satisfacao: string | null
          student_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          energia_ok?: boolean | null
          fome_excessiva?: boolean | null
          ganhou_massa?: boolean | null
          humor_ok?: boolean | null
          id?: string
          insonia?: boolean | null
          intestino_ok?: boolean | null
          observacoes?: string | null
          perdeu_peso?: boolean | null
          peso_atual?: number | null
          plan_id: string
          rendimento_treino?: string | null
          satisfacao?: string | null
          student_id: string
        }
        Update: {
          created_at?: string
          energia_ok?: boolean | null
          fome_excessiva?: boolean | null
          ganhou_massa?: boolean | null
          humor_ok?: boolean | null
          id?: string
          insonia?: boolean | null
          intestino_ok?: boolean | null
          observacoes?: string | null
          perdeu_peso?: boolean | null
          peso_atual?: number | null
          plan_id?: string
          rendimento_treino?: string | null
          satisfacao?: string | null
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "diet_readjustments_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "ai_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      diet_renewal_analysis: {
        Row: {
          adherence_score: number | null
          applied: boolean
          applied_at: string | null
          confidence_score: number | null
          context_snapshot: NonNullable<Json>
          created_at: string
          data_quality: string
          days_remaining: number
          decision_type: string | null
          draft_plan_id: string | null
          id: string
          meal_log_frequency: number | null
          plan_id: string
          priority: string | null
          rationale: string
          student_id: string
          suggested_action: string
          weight_trend: string | null
        }
        ComputedFields: never
        Insert: {
          adherence_score?: number | null
          applied?: boolean
          applied_at?: string | null
          confidence_score?: number | null
          context_snapshot?: NonNullable<Json>
          created_at?: string
          data_quality?: string
          days_remaining: number
          decision_type?: string | null
          draft_plan_id?: string | null
          id?: string
          meal_log_frequency?: number | null
          plan_id: string
          priority?: string | null
          rationale: string
          student_id: string
          suggested_action: string
          weight_trend?: string | null
        }
        Update: {
          adherence_score?: number | null
          applied?: boolean
          applied_at?: string | null
          confidence_score?: number | null
          context_snapshot?: NonNullable<Json>
          created_at?: string
          data_quality?: string
          days_remaining?: number
          decision_type?: string | null
          draft_plan_id?: string | null
          id?: string
          meal_log_frequency?: number | null
          plan_id?: string
          priority?: string | null
          rationale?: string
          student_id?: string
          suggested_action?: string
          weight_trend?: string | null
        }
        Relationships: []
      }
      dismissed_notifications: {
        Row: {
          created_at: string
          dismissed_month: string
          id: string
          notification_key: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          dismissed_month: string
          id?: string
          notification_key: string
          user_id: string
        }
        Update: {
          created_at?: string
          dismissed_month?: string
          id?: string
          notification_key?: string
          user_id?: string
        }
        Relationships: []
      }
      estimate_corrections: {
        Row: {
          adjusted_g: number | null
          created_at: string
          estimate_id: string
          estimated_g: number
          factor: number | null
          fonte: string
          food_id: string | null
          food_key: string
          food_name: string
          id: string
          meal_log_id: string | null
          real_g: number
          student_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          adjusted_g?: number | null
          created_at?: string
          estimate_id: string
          estimated_g: number
          factor?: number | null
          fonte: string
          food_id?: string | null
          food_key: string
          food_name?: string
          id?: string
          meal_log_id?: string | null
          real_g: number
          student_id: string
          updated_at?: string
        }
        Update: {
          adjusted_g?: number | null
          created_at?: string
          estimate_id?: string
          estimated_g?: number
          factor?: number | null
          fonte?: string
          food_id?: string | null
          food_key?: string
          food_name?: string
          id?: string
          meal_log_id?: string | null
          real_g?: number
          student_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "estimate_corrections_meal_log_id_fkey"
            columns: ["meal_log_id"]
            isOneToOne: false
            referencedRelation: "meal_weigh_logs"
            referencedColumns: ["id"]
          },
        ]
      }
      exercise_ai_corrections: {
        Row: {
          ai_descricao_visual: string
          ai_nome_sugerido: string
          created_at: string
          exercise_id: string | null
          grupo_correto: string
          id: string
          nome_correto: string
        }
        ComputedFields: never
        Insert: {
          ai_descricao_visual: string
          ai_nome_sugerido?: string
          created_at?: string
          exercise_id?: string | null
          grupo_correto?: string
          id?: string
          nome_correto: string
        }
        Update: {
          ai_descricao_visual?: string
          ai_nome_sugerido?: string
          created_at?: string
          exercise_id?: string | null
          grupo_correto?: string
          id?: string
          nome_correto?: string
        }
        Relationships: [
          {
            foreignKeyName: "exercise_ai_corrections_exercise_id_fkey"
            columns: ["exercise_id"]
            isOneToOne: false
            referencedRelation: "exercises"
            referencedColumns: ["id"]
          },
        ]
      }
      exercise_execution_videos: {
        Row: {
          admin_note: string | null
          cf_uid: string
          created_at: string
          duration_seconds: number | null
          exercise_id: string | null
          exercise_name: string
          id: string
          plan_id: string | null
          playback_url: string
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          student_id: string
          thumbnail_url: string | null
          updated_at: string
          workout_session_id: string | null
        }
        ComputedFields: never
        Insert: {
          admin_note?: string | null
          cf_uid: string
          created_at?: string
          duration_seconds?: number | null
          exercise_id?: string | null
          exercise_name: string
          id?: string
          plan_id?: string | null
          playback_url: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          student_id: string
          thumbnail_url?: string | null
          updated_at?: string
          workout_session_id?: string | null
        }
        Update: {
          admin_note?: string | null
          cf_uid?: string
          created_at?: string
          duration_seconds?: number | null
          exercise_id?: string | null
          exercise_name?: string
          id?: string
          plan_id?: string | null
          playback_url?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          student_id?: string
          thumbnail_url?: string | null
          updated_at?: string
          workout_session_id?: string | null
        }
        Relationships: []
      }
      exercise_metadata_adjudications: {
        Row: {
          adjudicated_at: string
          adjudicator_id: string | null
          changed_from_first_human_review: Json | null
          changed_from_safety_review: Json | null
          classifier_run_id: string | null
          created_at: string
          exercise_id: string
          field_final_status: NonNullable<Json>
          final_metadata: NonNullable<Json>
          id: string
          pilot_selection_id: string
          reason: string | null
          sources_considered: NonNullable<Json>
          updated_at: string
          vocabulary_version: string
        }
        ComputedFields: never
        Insert: {
          adjudicated_at?: string
          adjudicator_id?: string | null
          changed_from_first_human_review?: Json | null
          changed_from_safety_review?: Json | null
          classifier_run_id?: string | null
          created_at?: string
          exercise_id: string
          field_final_status?: NonNullable<Json>
          final_metadata?: NonNullable<Json>
          id?: string
          pilot_selection_id: string
          reason?: string | null
          sources_considered?: NonNullable<Json>
          updated_at?: string
          vocabulary_version?: string
        }
        Update: {
          adjudicated_at?: string
          adjudicator_id?: string | null
          changed_from_first_human_review?: Json | null
          changed_from_safety_review?: Json | null
          classifier_run_id?: string | null
          created_at?: string
          exercise_id?: string
          field_final_status?: NonNullable<Json>
          final_metadata?: NonNullable<Json>
          id?: string
          pilot_selection_id?: string
          reason?: string | null
          sources_considered?: NonNullable<Json>
          updated_at?: string
          vocabulary_version?: string
        }
        Relationships: [
          {
            foreignKeyName: "exercise_metadata_adjudications_exercise_id_fkey"
            columns: ["exercise_id"]
            isOneToOne: false
            referencedRelation: "exercises"
            referencedColumns: ["id"]
          },
        ]
      }
      exercise_metadata_ground_truth: {
        Row: {
          adjudicated_at: string | null
          adjudication_changes: NonNullable<Json>
          adjudicator_id: string | null
          change_reason: string | null
          changed_fields: string[] | null
          classifier_run_id: string | null
          comparison_revealed_at: string | null
          created_at: string
          diff: NonNullable<Json>
          evidence: NonNullable<Json>
          exercise_id: string
          field_notes: NonNullable<Json>
          field_review_status: NonNullable<Json>
          id: string
          is_current: boolean
          pilot_selection_id: string
          previous_review_version: number | null
          review_version: number
          reviewed_at: string | null
          reviewed_metadata: NonNullable<Json>
          reviewer_id: string | null
          reviewer_kind: string
          status: string
          updated_at: string
          vocabulary_version: string | null
        }
        ComputedFields: never
        Insert: {
          adjudicated_at?: string | null
          adjudication_changes?: NonNullable<Json>
          adjudicator_id?: string | null
          change_reason?: string | null
          changed_fields?: string[] | null
          classifier_run_id?: string | null
          comparison_revealed_at?: string | null
          created_at?: string
          diff?: NonNullable<Json>
          evidence?: NonNullable<Json>
          exercise_id: string
          field_notes?: NonNullable<Json>
          field_review_status?: NonNullable<Json>
          id?: string
          is_current?: boolean
          pilot_selection_id: string
          previous_review_version?: number | null
          review_version?: number
          reviewed_at?: string | null
          reviewed_metadata?: NonNullable<Json>
          reviewer_id?: string | null
          reviewer_kind?: string
          status?: string
          updated_at?: string
          vocabulary_version?: string | null
        }
        Update: {
          adjudicated_at?: string | null
          adjudication_changes?: NonNullable<Json>
          adjudicator_id?: string | null
          change_reason?: string | null
          changed_fields?: string[] | null
          classifier_run_id?: string | null
          comparison_revealed_at?: string | null
          created_at?: string
          diff?: NonNullable<Json>
          evidence?: NonNullable<Json>
          exercise_id?: string
          field_notes?: NonNullable<Json>
          field_review_status?: NonNullable<Json>
          id?: string
          is_current?: boolean
          pilot_selection_id?: string
          previous_review_version?: number | null
          review_version?: number
          reviewed_at?: string | null
          reviewed_metadata?: NonNullable<Json>
          reviewer_id?: string | null
          reviewer_kind?: string
          status?: string
          updated_at?: string
          vocabulary_version?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "exercise_metadata_ground_truth_exercise_id_fkey"
            columns: ["exercise_id"]
            isOneToOne: false
            referencedRelation: "exercises"
            referencedColumns: ["id"]
          },
        ]
      }
      exercise_metadata_suggestions: {
        Row: {
          applied_metadata: Json | null
          approval_type: string | null
          approved_fields: string[] | null
          classifier_run_id: string | null
          classifier_version: string | null
          confidence: number | null
          created_at: string
          exercise_id: string
          field_confidence: Json | null
          id: string
          matched_rules: string[] | null
          partially_approved_at: string | null
          proposed_metadata: NonNullable<Json>
          reasoning: string | null
          rejection_reason: string | null
          remaining_fields: string[] | null
          reviewed_at: string | null
          reviewed_by: string | null
          reviewer_changes: Json | null
          rules_version: string | null
          source: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          applied_metadata?: Json | null
          approval_type?: string | null
          approved_fields?: string[] | null
          classifier_run_id?: string | null
          classifier_version?: string | null
          confidence?: number | null
          created_at?: string
          exercise_id: string
          field_confidence?: Json | null
          id?: string
          matched_rules?: string[] | null
          partially_approved_at?: string | null
          proposed_metadata: NonNullable<Json>
          reasoning?: string | null
          rejection_reason?: string | null
          remaining_fields?: string[] | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          reviewer_changes?: Json | null
          rules_version?: string | null
          source?: string | null
          status?: string
        }
        Update: {
          applied_metadata?: Json | null
          approval_type?: string | null
          approved_fields?: string[] | null
          classifier_run_id?: string | null
          classifier_version?: string | null
          confidence?: number | null
          created_at?: string
          exercise_id?: string
          field_confidence?: Json | null
          id?: string
          matched_rules?: string[] | null
          partially_approved_at?: string | null
          proposed_metadata?: NonNullable<Json>
          reasoning?: string | null
          rejection_reason?: string | null
          remaining_fields?: string[] | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          reviewer_changes?: Json | null
          rules_version?: string | null
          source?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "exercise_metadata_suggestions_exercise_id_fkey"
            columns: ["exercise_id"]
            isOneToOne: false
            referencedRelation: "exercises"
            referencedColumns: ["id"]
          },
        ]
      }
      exercise_pain_reports: {
        Row: {
          created_at: string
          exercise_name: string
          id: string
          intensity: string
          plan_id: string | null
          region: string
          student_id: string
          updated_at: string
          workout_session_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          exercise_name: string
          id?: string
          intensity: string
          plan_id?: string | null
          region: string
          student_id: string
          updated_at?: string
          workout_session_id?: string | null
        }
        Update: {
          created_at?: string
          exercise_name?: string
          id?: string
          intensity?: string
          plan_id?: string | null
          region?: string
          student_id?: string
          updated_at?: string
          workout_session_id?: string | null
        }
        Relationships: []
      }
      exercise_set_logs: {
        Row: {
          camera_metrics: Json | null
          created_at: string
          day_name: string | null
          exercise_name: string
          exercise_slot_id: string | null
          id: string
          muscle_group: string | null
          performed_at: string
          phase: string | null
          reps: number | null
          rir: number | null
          rpe: number | null
          session_id: string | null
          set_number: number
          set_type: string | null
          source: string | null
          student_id: string
          sub_records: Json | null
          training_method: string | null
          weight_kg: number | null
        }
        ComputedFields: never
        Insert: {
          camera_metrics?: Json | null
          created_at?: string
          day_name?: string | null
          exercise_name: string
          exercise_slot_id?: string | null
          id?: string
          muscle_group?: string | null
          performed_at?: string
          phase?: string | null
          reps?: number | null
          rir?: number | null
          rpe?: number | null
          session_id?: string | null
          set_number: number
          set_type?: string | null
          source?: string | null
          student_id: string
          sub_records?: Json | null
          training_method?: string | null
          weight_kg?: number | null
        }
        Update: {
          camera_metrics?: Json | null
          created_at?: string
          day_name?: string | null
          exercise_name?: string
          exercise_slot_id?: string | null
          id?: string
          muscle_group?: string | null
          performed_at?: string
          phase?: string | null
          reps?: number | null
          rir?: number | null
          rpe?: number | null
          session_id?: string | null
          set_number?: number
          set_type?: string | null
          source?: string | null
          student_id?: string
          sub_records?: Json | null
          training_method?: string | null
          weight_kg?: number | null
        }
        Relationships: []
      }
      exercise_variation_groups: {
        Row: {
          created_at: string
          descricao: string | null
          exercise_ids: string[]
          id: string
          nome: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          descricao?: string | null
          exercise_ids?: string[]
          id?: string
          nome: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          descricao?: string | null
          exercise_ids?: string[]
          id?: string
          nome?: string
          updated_at?: string
        }
        Relationships: []
      }
      exercises: {
        Row: {
          ajustes: string[] | null
          axial_load: string | null
          balance_requirement: string | null
          contraindications: string[] | null
          created_at: string
          equipment_type: string | null
          exercise_class: string | null
          fatigue_cost: string | null
          ginasio: string | null
          grupo_muscular: string
          grupos_musculares: string[]
          id: string
          imagem_loop_url: string | null
          imagem_url: string | null
          lumbar_load: string | null
          metadata_confidence: number | null
          metadata_field_confidence: Json | null
          metadata_field_source: Json | null
          metadata_field_verified: Json | null
          metadata_reviewed_at: string | null
          metadata_reviewed_by: string | null
          metadata_source: string | null
          metadata_status: string | null
          metadata_version: number | null
          movement_pattern: string | null
          nome: string
          primary_muscles: string[] | null
          requires_load_logging: boolean
          safe_to_failure: boolean | null
          secondary_muscles: string[] | null
          stability_level: string | null
          technical_complexity: string | null
          video_embed: string | null
        }
        ComputedFields: never
        Insert: {
          ajustes?: string[] | null
          axial_load?: string | null
          balance_requirement?: string | null
          contraindications?: string[] | null
          created_at?: string
          equipment_type?: string | null
          exercise_class?: string | null
          fatigue_cost?: string | null
          ginasio?: string | null
          grupo_muscular: string
          grupos_musculares?: string[]
          id?: string
          imagem_loop_url?: string | null
          imagem_url?: string | null
          lumbar_load?: string | null
          metadata_confidence?: number | null
          metadata_field_confidence?: Json | null
          metadata_field_source?: Json | null
          metadata_field_verified?: Json | null
          metadata_reviewed_at?: string | null
          metadata_reviewed_by?: string | null
          metadata_source?: string | null
          metadata_status?: string | null
          metadata_version?: number | null
          movement_pattern?: string | null
          nome: string
          primary_muscles?: string[] | null
          requires_load_logging?: boolean
          safe_to_failure?: boolean | null
          secondary_muscles?: string[] | null
          stability_level?: string | null
          technical_complexity?: string | null
          video_embed?: string | null
        }
        Update: {
          ajustes?: string[] | null
          axial_load?: string | null
          balance_requirement?: string | null
          contraindications?: string[] | null
          created_at?: string
          equipment_type?: string | null
          exercise_class?: string | null
          fatigue_cost?: string | null
          ginasio?: string | null
          grupo_muscular?: string
          grupos_musculares?: string[]
          id?: string
          imagem_loop_url?: string | null
          imagem_url?: string | null
          lumbar_load?: string | null
          metadata_confidence?: number | null
          metadata_field_confidence?: Json | null
          metadata_field_source?: Json | null
          metadata_field_verified?: Json | null
          metadata_reviewed_at?: string | null
          metadata_reviewed_by?: string | null
          metadata_source?: string | null
          metadata_status?: string | null
          metadata_version?: number | null
          movement_pattern?: string | null
          nome?: string
          primary_muscles?: string[] | null
          requires_load_logging?: boolean
          safe_to_failure?: boolean | null
          secondary_muscles?: string[] | null
          stability_level?: string | null
          technical_complexity?: string | null
          video_embed?: string | null
        }
        Relationships: []
      }
      financial_alerts: {
        Row: {
          admin_id: string
          alert_type: Database["public"]["Enums"]["financial_alert_type"]
          created_at: string
          due_date: string | null
          id: string
          message: string | null
          resolved_at: string | null
          status: string
          student_id: string
          title: string
        }
        ComputedFields: never
        Insert: {
          admin_id: string
          alert_type: Database["public"]["Enums"]["financial_alert_type"]
          created_at?: string
          due_date?: string | null
          id?: string
          message?: string | null
          resolved_at?: string | null
          status?: string
          student_id: string
          title?: string
        }
        Update: {
          admin_id?: string
          alert_type?: Database["public"]["Enums"]["financial_alert_type"]
          created_at?: string
          due_date?: string | null
          id?: string
          message?: string | null
          resolved_at?: string | null
          status?: string
          student_id?: string
          title?: string
        }
        Relationships: []
      }
      food_aliases: {
        Row: {
          alias: string
          created_at: string
          food_id: string
          id: string
        }
        ComputedFields: never
        Insert: {
          alias: string
          created_at?: string
          food_id: string
          id?: string
        }
        Update: {
          alias?: string
          created_at?: string
          food_id?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "food_aliases_food_id_fkey"
            columns: ["food_id"]
            isOneToOne: false
            referencedRelation: "foods"
            referencedColumns: ["id"]
          },
        ]
      }
      food_scan_reviews: {
        Row: {
          auto: boolean
          barcode: string | null
          created_at: string
          food_id: string | null
          product_key: string
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          auto?: boolean
          barcode?: string | null
          created_at?: string
          food_id?: string | null
          product_key: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
        }
        Update: {
          auto?: boolean
          barcode?: string | null
          created_at?: string
          food_id?: string | null
          product_key?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
        }
        Relationships: []
      }
      food_scans: {
        Row: {
          additives: NonNullable<Json>
          ai_evaluation: string | null
          aluno_id: string
          barcode: string | null
          brand: string | null
          consumed_at: string | null
          consumed_grams: number | null
          created_at: string
          id: string
          image_url: string | null
          nutriments: NonNullable<Json>
          photo_paths: string[]
          product_name: string | null
          score: number | null
          score_label: string | null
          source: string
        }
        ComputedFields: never
        Insert: {
          additives?: NonNullable<Json>
          ai_evaluation?: string | null
          aluno_id: string
          barcode?: string | null
          brand?: string | null
          consumed_at?: string | null
          consumed_grams?: number | null
          created_at?: string
          id?: string
          image_url?: string | null
          nutriments?: NonNullable<Json>
          photo_paths?: string[]
          product_name?: string | null
          score?: number | null
          score_label?: string | null
          source?: string
        }
        Update: {
          additives?: NonNullable<Json>
          ai_evaluation?: string | null
          aluno_id?: string
          barcode?: string | null
          brand?: string | null
          consumed_at?: string | null
          consumed_grams?: number | null
          created_at?: string
          id?: string
          image_url?: string | null
          nutriments?: NonNullable<Json>
          photo_paths?: string[]
          product_name?: string | null
          score?: number | null
          score_label?: string | null
          source?: string
        }
        Relationships: []
      }
      food_unit_weights: {
        Row: {
          created_at: string
          food_id: string
          gramas: number
          id: string
          tamanho: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          food_id: string
          gramas: number
          id?: string
          tamanho: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          food_id?: string
          gramas?: number
          id?: string
          tamanho?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "food_unit_weights_food_id_fkey"
            columns: ["food_id"]
            isOneToOne: false
            referencedRelation: "foods"
            referencedColumns: ["id"]
          },
        ]
      }
      foods: {
        Row: {
          barcode: string | null
          brand: string | null
          calories: number
          carbs: number
          categoria: string | null
          created_at: string
          fats: number
          fiber: number | null
          id: string
          name: string
          portion: string
          portion_size: number
          protein: number
          reference_table: string | null
          source: string | null
          source_food_id: string | null
        }
        ComputedFields: never
        Insert: {
          barcode?: string | null
          brand?: string | null
          calories?: number
          carbs?: number
          categoria?: string | null
          created_at?: string
          fats?: number
          fiber?: number | null
          id?: string
          name: string
          portion?: string
          portion_size?: number
          protein?: number
          reference_table?: string | null
          source?: string | null
          source_food_id?: string | null
        }
        Update: {
          barcode?: string | null
          brand?: string | null
          calories?: number
          carbs?: number
          categoria?: string | null
          created_at?: string
          fats?: number
          fiber?: number | null
          id?: string
          name?: string
          portion?: string
          portion_size?: number
          protein?: number
          reference_table?: string | null
          source?: string | null
          source_food_id?: string | null
        }
        Relationships: []
      }
      goals: {
        Row: {
          created_at: string
          id: string
          meta_gordura: number | null
          meta_medidas: string | null
          meta_peso: number | null
          observacoes: string | null
          prazo: string | null
          student_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          meta_gordura?: number | null
          meta_medidas?: string | null
          meta_peso?: number | null
          observacoes?: string | null
          prazo?: string | null
          student_id: string
        }
        Update: {
          created_at?: string
          id?: string
          meta_gordura?: number | null
          meta_medidas?: string | null
          meta_peso?: number | null
          observacoes?: string | null
          prazo?: string | null
          student_id?: string
        }
        Relationships: []
      }
      hr_zones: {
        Row: {
          created_at: string
          data_calculo: string
          fc_repouso: number
          fcmax_estimada: number
          fcmax_formula: string
          hrr: number
          id: string
          student_id: string
          updated_at: string
          zonas_karvonen: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data_calculo?: string
          fc_repouso: number
          fcmax_estimada: number
          fcmax_formula?: string
          hrr: number
          id?: string
          student_id: string
          updated_at?: string
          zonas_karvonen?: NonNullable<Json>
        }
        Update: {
          created_at?: string
          data_calculo?: string
          fc_repouso?: number
          fcmax_estimada?: number
          fcmax_formula?: string
          hrr?: number
          id?: string
          student_id?: string
          updated_at?: string
          zonas_karvonen?: NonNullable<Json>
        }
        Relationships: []
      }
      meal_bank: {
        Row: {
          active: boolean
          code: string
          created_at: string
          id: string
          name: string
          origin: string
          prep: string | null
          slot: string
          tags: string[]
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          code: string
          created_at?: string
          id?: string
          name: string
          origin?: string
          prep?: string | null
          slot: string
          tags?: string[]
        }
        Update: {
          active?: boolean
          code?: string
          created_at?: string
          id?: string
          name?: string
          origin?: string
          prep?: string | null
          slot?: string
          tags?: string[]
        }
        Relationships: []
      }
      meal_bank_items: {
        Row: {
          food_id: string
          grams: number
          id: string
          meal_id: string
          ordem: number
        }
        ComputedFields: never
        Insert: {
          food_id: string
          grams: number
          id?: string
          meal_id: string
          ordem?: number
        }
        Update: {
          food_id?: string
          grams?: number
          id?: string
          meal_id?: string
          ordem?: number
        }
        Relationships: [
          {
            foreignKeyName: "meal_bank_items_food_id_fkey"
            columns: ["food_id"]
            isOneToOne: false
            referencedRelation: "foods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meal_bank_items_meal_id_fkey"
            columns: ["meal_id"]
            isOneToOne: false
            referencedRelation: "meal_bank"
            referencedColumns: ["id"]
          },
        ]
      }
      meal_weigh_logs: {
        Row: {
          created_at: string
          diet_plan_id: string | null
          id: string
          items: NonNullable<Json>
          log_date: string
          meal_index: number | null
          meal_name: string
          meal_time: string | null
          planned: Json | null
          student_id: string
          total_c: number
          total_g: number
          total_kcal: number
          total_p: number
          unweighed: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          diet_plan_id?: string | null
          id?: string
          items?: NonNullable<Json>
          log_date?: string
          meal_index?: number | null
          meal_name?: string
          meal_time?: string | null
          planned?: Json | null
          student_id: string
          total_c?: number
          total_g?: number
          total_kcal?: number
          total_p?: number
          unweighed?: NonNullable<Json>
        }
        Update: {
          created_at?: string
          diet_plan_id?: string | null
          id?: string
          items?: NonNullable<Json>
          log_date?: string
          meal_index?: number | null
          meal_name?: string
          meal_time?: string | null
          planned?: Json | null
          student_id?: string
          total_c?: number
          total_g?: number
          total_kcal?: number
          total_p?: number
          unweighed?: NonNullable<Json>
        }
        Relationships: []
      }
      metadata_vocabularies: {
        Row: {
          aliases: NonNullable<Json>
          created_at: string
          equipment_hierarchy: NonNullable<Json>
          frozen_at: string
          id: string
          movement_patterns: NonNullable<Json>
          muscles_canonical: NonNullable<Json>
          not_applicable_rules: NonNullable<Json>
          notes: string | null
          version: string
        }
        ComputedFields: never
        Insert: {
          aliases?: NonNullable<Json>
          created_at?: string
          equipment_hierarchy: NonNullable<Json>
          frozen_at?: string
          id?: string
          movement_patterns: NonNullable<Json>
          muscles_canonical: NonNullable<Json>
          not_applicable_rules: NonNullable<Json>
          notes?: string | null
          version: string
        }
        Update: {
          aliases?: NonNullable<Json>
          created_at?: string
          equipment_hierarchy?: NonNullable<Json>
          frozen_at?: string
          id?: string
          movement_patterns?: NonNullable<Json>
          muscles_canonical?: NonNullable<Json>
          not_applicable_rules?: NonNullable<Json>
          notes?: string | null
          version?: string
        }
        Relationships: []
      }
      missed_sessions: {
        Row: {
          created_at: string
          day_name: string
          id: string
          note: string | null
          plan_id: string | null
          reason: string
          scheduled_date: string
          student_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          day_name: string
          id?: string
          note?: string | null
          plan_id?: string | null
          reason: string
          scheduled_date: string
          student_id: string
        }
        Update: {
          created_at?: string
          day_name?: string
          id?: string
          note?: string | null
          plan_id?: string | null
          reason?: string
          scheduled_date?: string
          student_id?: string
        }
        Relationships: []
      }
      office_plan_drafts: {
        Row: {
          ai_plan_id: string | null
          created_at: string
          discarded_at: string | null
          error: Json | null
          id: string
          instrucoes: string | null
          published_at: string | null
          published_plan_id: string | null
          request_payload: Json | null
          respostas: NonNullable<Json>
          result_payload: Json | null
          resumo_legivel: string | null
          status: string
          student_id: string
          tipo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ai_plan_id?: string | null
          created_at?: string
          discarded_at?: string | null
          error?: Json | null
          id?: string
          instrucoes?: string | null
          published_at?: string | null
          published_plan_id?: string | null
          request_payload?: Json | null
          respostas?: NonNullable<Json>
          result_payload?: Json | null
          resumo_legivel?: string | null
          status?: string
          student_id: string
          tipo: string
          updated_at?: string
        }
        Update: {
          ai_plan_id?: string | null
          created_at?: string
          discarded_at?: string | null
          error?: Json | null
          id?: string
          instrucoes?: string | null
          published_at?: string | null
          published_plan_id?: string | null
          request_payload?: Json | null
          respostas?: NonNullable<Json>
          result_payload?: Json | null
          resumo_legivel?: string | null
          status?: string
          student_id?: string
          tipo?: string
          updated_at?: string
        }
        Relationships: []
      }
      payments: {
        Row: {
          admin_id: string
          amount: number
          billing_plan_id: string | null
          created_at: string
          currency: string
          description: string | null
          due_date: string | null
          id: string
          notes: string | null
          paid_at: string | null
          payment_method: Database["public"]["Enums"]["payment_method"]
          receipt_url: string | null
          reference_month: string | null
          status: Database["public"]["Enums"]["payment_status"]
          student_id: string
          type: Database["public"]["Enums"]["payment_type"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          admin_id: string
          amount?: number
          billing_plan_id?: string | null
          created_at?: string
          currency?: string
          description?: string | null
          due_date?: string | null
          id?: string
          notes?: string | null
          paid_at?: string | null
          payment_method?: Database["public"]["Enums"]["payment_method"]
          receipt_url?: string | null
          reference_month?: string | null
          status?: Database["public"]["Enums"]["payment_status"]
          student_id: string
          type?: Database["public"]["Enums"]["payment_type"]
          updated_at?: string
        }
        Update: {
          admin_id?: string
          amount?: number
          billing_plan_id?: string | null
          created_at?: string
          currency?: string
          description?: string | null
          due_date?: string | null
          id?: string
          notes?: string | null
          paid_at?: string | null
          payment_method?: Database["public"]["Enums"]["payment_method"]
          receipt_url?: string | null
          reference_month?: string | null
          status?: Database["public"]["Enums"]["payment_status"]
          student_id?: string
          type?: Database["public"]["Enums"]["payment_type"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "payments_billing_plan_id_fkey"
            columns: ["billing_plan_id"]
            isOneToOne: false
            referencedRelation: "student_billing_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      performance_tests: {
        Row: {
          agachamento_score: number | null
          assessment_id: string
          cooper_12min: number | null
          id: string
          mobilidade_ombro: string | null
          mobilidade_quadril: string | null
          mobilidade_tornozelo: string | null
          observacoes: string | null
          plank: number | null
          pushup: number | null
          salto_vertical: number | null
        }
        ComputedFields: never
        Insert: {
          agachamento_score?: number | null
          assessment_id: string
          cooper_12min?: number | null
          id?: string
          mobilidade_ombro?: string | null
          mobilidade_quadril?: string | null
          mobilidade_tornozelo?: string | null
          observacoes?: string | null
          plank?: number | null
          pushup?: number | null
          salto_vertical?: number | null
        }
        Update: {
          agachamento_score?: number | null
          assessment_id?: string
          cooper_12min?: number | null
          id?: string
          mobilidade_ombro?: string | null
          mobilidade_quadril?: string | null
          mobilidade_tornozelo?: string | null
          observacoes?: string | null
          plank?: number | null
          pushup?: number | null
          salto_vertical?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "performance_tests_assessment_id_fkey"
            columns: ["assessment_id"]
            isOneToOne: true
            referencedRelation: "assessments"
            referencedColumns: ["id"]
          },
        ]
      }
      plan_translations: {
        Row: {
          content_hash: string
          created_at: string
          id: string
          language: string
          plan_id: string | null
          translated: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          content_hash: string
          created_at?: string
          id?: string
          language: string
          plan_id?: string | null
          translated: NonNullable<Json>
        }
        Update: {
          content_hash?: string
          created_at?: string
          id?: string
          language?: string
          plan_id?: string | null
          translated?: NonNullable<Json>
        }
        Relationships: []
      }
      posture: {
        Row: {
          assessment_id: string
          id: string
          observacoes: string | null
          vista_anterior: Json | null
          vista_lateral: Json | null
          vista_posterior: Json | null
        }
        ComputedFields: never
        Insert: {
          assessment_id: string
          id?: string
          observacoes?: string | null
          vista_anterior?: Json | null
          vista_lateral?: Json | null
          vista_posterior?: Json | null
        }
        Update: {
          assessment_id?: string
          id?: string
          observacoes?: string | null
          vista_anterior?: Json | null
          vista_lateral?: Json | null
          vista_posterior?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "posture_assessment_id_fkey"
            columns: ["assessment_id"]
            isOneToOne: true
            referencedRelation: "assessments"
            referencedColumns: ["id"]
          },
        ]
      }
      posture_scans: {
        Row: {
          angles_json: Json | null
          assessment_id: string | null
          attention_points_json: Json | null
          back_depth_url: string | null
          back_photo_url: string | null
          created_at: string
          device_has_lidar: boolean | null
          front_depth_url: string | null
          front_photo_url: string | null
          height_cm: number | null
          id: string
          mode: string | null
          notes: string | null
          overrides_json: Json | null
          pose_keypoints_json: Json | null
          region_scores_json: Json | null
          sex: string | null
          shoulder_tests_json: Json | null
          side_depth_url: string | null
          side_photo_url: string | null
          student_id: string
        }
        ComputedFields: never
        Insert: {
          angles_json?: Json | null
          assessment_id?: string | null
          attention_points_json?: Json | null
          back_depth_url?: string | null
          back_photo_url?: string | null
          created_at?: string
          device_has_lidar?: boolean | null
          front_depth_url?: string | null
          front_photo_url?: string | null
          height_cm?: number | null
          id?: string
          mode?: string | null
          notes?: string | null
          overrides_json?: Json | null
          pose_keypoints_json?: Json | null
          region_scores_json?: Json | null
          sex?: string | null
          shoulder_tests_json?: Json | null
          side_depth_url?: string | null
          side_photo_url?: string | null
          student_id: string
        }
        Update: {
          angles_json?: Json | null
          assessment_id?: string | null
          attention_points_json?: Json | null
          back_depth_url?: string | null
          back_photo_url?: string | null
          created_at?: string
          device_has_lidar?: boolean | null
          front_depth_url?: string | null
          front_photo_url?: string | null
          height_cm?: number | null
          id?: string
          mode?: string | null
          notes?: string | null
          overrides_json?: Json | null
          pose_keypoints_json?: Json | null
          region_scores_json?: Json | null
          sex?: string | null
          shoulder_tests_json?: Json | null
          side_depth_url?: string | null
          side_photo_url?: string | null
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "posture_scans_assessment_id_fkey"
            columns: ["assessment_id"]
            isOneToOne: false
            referencedRelation: "assessments"
            referencedColumns: ["id"]
          },
        ]
      }
      products_cache: {
        Row: {
          barcode: string
          data: NonNullable<Json>
          fetched_at: string
        }
        ComputedFields: never
        Insert: {
          barcode: string
          data: NonNullable<Json>
          fetched_at?: string
        }
        Update: {
          barcode?: string
          data?: NonNullable<Json>
          fetched_at?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string
          email: string
          id: string
          nome: string
          telefone: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string
          id?: string
          nome?: string
          telefone?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          nome?: string
          telefone?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      progress_notes: {
        Row: {
          created_at: string
          data: string
          id: string
          nota: string
          student_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data?: string
          id?: string
          nota: string
          student_id: string
        }
        Update: {
          created_at?: string
          data?: string
          id?: string
          nota?: string
          student_id?: string
        }
        Relationships: []
      }
      push_notification_log: {
        Row: {
          created_at: string
          data: Json | null
          error: string | null
          id: string
          message: string
          onesignal_id: string | null
          recipient_user_id: string | null
          sender_user_id: string | null
          status: string
          title: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data?: Json | null
          error?: string | null
          id?: string
          message: string
          onesignal_id?: string | null
          recipient_user_id?: string | null
          sender_user_id?: string | null
          status?: string
          title: string
        }
        Update: {
          created_at?: string
          data?: Json | null
          error?: string | null
          id?: string
          message?: string
          onesignal_id?: string | null
          recipient_user_id?: string | null
          sender_user_id?: string | null
          status?: string
          title?: string
        }
        Relationships: []
      }
      push_reminder_runs: {
        Row: {
          created_at: string
          id: string
          reminder_key: string
          run_date: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          reminder_key: string
          run_date?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          reminder_key?: string
          run_date?: string
          user_id?: string | null
        }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          active: boolean
          created_at: string
          id: string
          platform: string
          player_id: string
          updated_at: string
          user_agent: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          platform?: string
          player_id: string
          updated_at?: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          platform?: string
          player_id?: string
          updated_at?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: []
      }
      run_sessions: {
        Row: {
          avg_pace_s_per_km: number | null
          calories: number | null
          completed_at: string | null
          created_at: string
          distance_m: number
          duration_s: number
          elevation_gain_m: number | null
          encoded_polyline: string | null
          id: string
          last_active_at: string | null
          plan_id: string | null
          session_state: Json | null
          source: string
          splits: NonNullable<Json>
          started_at: string | null
          status: string
          student_id: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          avg_pace_s_per_km?: number | null
          calories?: number | null
          completed_at?: string | null
          created_at?: string
          distance_m?: number
          duration_s?: number
          elevation_gain_m?: number | null
          encoded_polyline?: string | null
          id: string
          last_active_at?: string | null
          plan_id?: string | null
          session_state?: Json | null
          source?: string
          splits?: NonNullable<Json>
          started_at?: string | null
          status?: string
          student_id: string
          updated_at?: string | null
        }
        Update: {
          avg_pace_s_per_km?: number | null
          calories?: number | null
          completed_at?: string | null
          created_at?: string
          distance_m?: number
          duration_s?: number
          elevation_gain_m?: number | null
          encoded_polyline?: string | null
          id?: string
          last_active_at?: string | null
          plan_id?: string | null
          session_state?: Json | null
          source?: string
          splits?: NonNullable<Json>
          started_at?: string | null
          status?: string
          student_id?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "run_sessions_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "ai_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      savings_deposits: {
        Row: {
          created_at: string
          depositado_em: string
          goal_id: string
          id: string
          valor: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          depositado_em?: string
          goal_id: string
          id?: string
          valor: number
        }
        Update: {
          created_at?: string
          depositado_em?: string
          goal_id?: string
          id?: string
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "savings_deposits_goal_id_fkey"
            columns: ["goal_id"]
            isOneToOne: false
            referencedRelation: "savings_goals"
            referencedColumns: ["id"]
          },
        ]
      }
      savings_goals: {
        Row: {
          created_at: string
          fim: string
          id: string
          inicio: string
          max_valor: number
          meta_valor: number
          nome: string
          owner_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          fim: string
          id?: string
          inicio: string
          max_valor: number
          meta_valor: number
          nome?: string
          owner_id?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          fim?: string
          id?: string
          inicio?: string
          max_valor?: number
          meta_valor?: number
          nome?: string
          owner_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      scheduled_notifications: {
        Row: {
          created_at: string
          error_message: string | null
          event_id: string
          id: string
          notification_type: Database["public"]["Enums"]["calendar_notification_type"]
          recipient_type: string
          recipient_user_id: string
          scheduled_for: string
          sent_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_message?: string | null
          event_id: string
          id?: string
          notification_type: Database["public"]["Enums"]["calendar_notification_type"]
          recipient_type?: string
          recipient_user_id: string
          scheduled_for: string
          sent_at?: string | null
          status?: string
        }
        Update: {
          created_at?: string
          error_message?: string | null
          event_id?: string
          id?: string
          notification_type?: Database["public"]["Enums"]["calendar_notification_type"]
          recipient_type?: string
          recipient_user_id?: string
          scheduled_for?: string
          sent_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "scheduled_notifications_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "calendar_events"
            referencedColumns: ["id"]
          },
        ]
      }
      set_video_reviews: {
        Row: {
          coach_comment: string | null
          coach_marks: NonNullable<Json>
          created_at: string
          duration_s: number | null
          exercise_key: string
          exercise_name: string
          exercise_set_log_id: string | null
          id: string
          load_kg: number | null
          mime: string | null
          rep_marks: NonNullable<Json>
          reps: number | null
          reviewed_at: string | null
          reviewed_by: string | null
          session_id: string | null
          set_number: number
          set_type: string | null
          size_bytes: number | null
          status: string
          student_id: string
          tags: string[]
          video_deleted_at: string | null
          video_path: string
        }
        ComputedFields: never
        Insert: {
          coach_comment?: string | null
          coach_marks?: NonNullable<Json>
          created_at?: string
          duration_s?: number | null
          exercise_key: string
          exercise_name: string
          exercise_set_log_id?: string | null
          id?: string
          load_kg?: number | null
          mime?: string | null
          rep_marks?: NonNullable<Json>
          reps?: number | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          session_id?: string | null
          set_number?: number
          set_type?: string | null
          size_bytes?: number | null
          status?: string
          student_id: string
          tags?: string[]
          video_deleted_at?: string | null
          video_path: string
        }
        Update: {
          coach_comment?: string | null
          coach_marks?: NonNullable<Json>
          created_at?: string
          duration_s?: number | null
          exercise_key?: string
          exercise_name?: string
          exercise_set_log_id?: string | null
          id?: string
          load_kg?: number | null
          mime?: string | null
          rep_marks?: NonNullable<Json>
          reps?: number | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          session_id?: string | null
          set_number?: number
          set_type?: string | null
          size_bytes?: number | null
          status?: string
          student_id?: string
          tags?: string[]
          video_deleted_at?: string | null
          video_path?: string
        }
        Relationships: []
      }
      skinfold_measurements: {
        Row: {
          assessment_id: string
          created_at: string
          id: string
          measurement_1: number | null
          measurement_2: number | null
          measurement_3: number | null
          quality_status: string | null
          site: string
          used_value: number | null
          variation_percent: number | null
        }
        ComputedFields: never
        Insert: {
          assessment_id: string
          created_at?: string
          id?: string
          measurement_1?: number | null
          measurement_2?: number | null
          measurement_3?: number | null
          quality_status?: string | null
          site: string
          used_value?: number | null
          variation_percent?: number | null
        }
        Update: {
          assessment_id?: string
          created_at?: string
          id?: string
          measurement_1?: number | null
          measurement_2?: number | null
          measurement_3?: number | null
          quality_status?: string | null
          site?: string
          used_value?: number | null
          variation_percent?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "skinfold_measurements_assessment_id_fkey"
            columns: ["assessment_id"]
            isOneToOne: false
            referencedRelation: "assessments"
            referencedColumns: ["id"]
          },
        ]
      }
      skinfolds: {
        Row: {
          abdominal: number | null
          assessment_id: string
          axilar_media: number | null
          biceps: number | null
          coxa: number | null
          id: string
          metodo: string | null
          panturrilha_medial: number | null
          peitoral: number | null
          subescapular: number | null
          suprailiaca: number | null
          supraspinale: number | null
          triceps: number | null
        }
        ComputedFields: never
        Insert: {
          abdominal?: number | null
          assessment_id: string
          axilar_media?: number | null
          biceps?: number | null
          coxa?: number | null
          id?: string
          metodo?: string | null
          panturrilha_medial?: number | null
          peitoral?: number | null
          subescapular?: number | null
          suprailiaca?: number | null
          supraspinale?: number | null
          triceps?: number | null
        }
        Update: {
          abdominal?: number | null
          assessment_id?: string
          axilar_media?: number | null
          biceps?: number | null
          coxa?: number | null
          id?: string
          metodo?: string | null
          panturrilha_medial?: number | null
          peitoral?: number | null
          subescapular?: number | null
          suprailiaca?: number | null
          supraspinale?: number | null
          triceps?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "skinfolds_assessment_id_fkey"
            columns: ["assessment_id"]
            isOneToOne: true
            referencedRelation: "assessments"
            referencedColumns: ["id"]
          },
        ]
      }
      social_media_posts: {
        Row: {
          cover_path: string | null
          created_at: string
          created_by: string
          file_paths: string[]
          id: string
          kind: string
          meta: NonNullable<Json>
          student_id: string | null
          title: string | null
        }
        ComputedFields: never
        Insert: {
          cover_path?: string | null
          created_at?: string
          created_by: string
          file_paths?: string[]
          id?: string
          kind: string
          meta?: NonNullable<Json>
          student_id?: string | null
          title?: string | null
        }
        Update: {
          cover_path?: string | null
          created_at?: string
          created_by?: string
          file_paths?: string[]
          id?: string
          kind?: string
          meta?: NonNullable<Json>
          student_id?: string | null
          title?: string | null
        }
        Relationships: []
      }
      student_billing_plans: {
        Row: {
          admin_id: string
          amount: number
          billing_frequency: string
          created_at: string
          currency: string
          description: string
          due_day: number
          end_date: string | null
          id: string
          notes: string
          service_type: string
          start_date: string
          status: string
          student_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          admin_id: string
          amount?: number
          billing_frequency?: string
          created_at?: string
          currency?: string
          description?: string
          due_day?: number
          end_date?: string | null
          id?: string
          notes?: string
          service_type?: string
          start_date?: string
          status?: string
          student_id: string
          updated_at?: string
        }
        Update: {
          admin_id?: string
          amount?: number
          billing_frequency?: string
          created_at?: string
          currency?: string
          description?: string
          due_day?: number
          end_date?: string | null
          id?: string
          notes?: string
          service_type?: string
          start_date?: string
          status?: string
          student_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      student_diet_override_events: {
        Row: {
          action: string
          actor_id: string | null
          actor_role: string
          created_at: string
          groups: Json | null
          id: string
          plan_id: string
          student_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          actor_role: string
          created_at?: string
          groups?: Json | null
          id?: string
          plan_id: string
          student_id: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          actor_role?: string
          created_at?: string
          groups?: Json | null
          id?: string
          plan_id?: string
          student_id?: string
        }
        Relationships: []
      }
      student_diet_overrides: {
        Row: {
          created_at: string
          edited_meta: NonNullable<Json>
          groups: NonNullable<Json>
          id: string
          plan_id: string
          student_id: string
          substitutions: NonNullable<Json>
          updated_at: string
          updated_by: string | null
          updated_by_role: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          edited_meta?: NonNullable<Json>
          groups?: NonNullable<Json>
          id?: string
          plan_id: string
          student_id: string
          substitutions?: NonNullable<Json>
          updated_at?: string
          updated_by?: string | null
          updated_by_role?: string | null
        }
        Update: {
          created_at?: string
          edited_meta?: NonNullable<Json>
          groups?: NonNullable<Json>
          id?: string
          plan_id?: string
          student_id?: string
          substitutions?: NonNullable<Json>
          updated_at?: string
          updated_by?: string | null
          updated_by_role?: string | null
        }
        Relationships: []
      }
      student_events: {
        Row: {
          created_at: string
          event_type: string
          id: string
          metadata: NonNullable<Json>
          student_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_type: string
          id?: string
          metadata?: NonNullable<Json>
          student_id: string
        }
        Update: {
          created_at?: string
          event_type?: string
          id?: string
          metadata?: NonNullable<Json>
          student_id?: string
        }
        Relationships: []
      }
      student_exercise_adjustments: {
        Row: {
          created_at: string
          exercise_id: string
          id: string
          student_id: string
          updated_at: string
          valores: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          exercise_id: string
          id?: string
          student_id: string
          updated_at?: string
          valores?: NonNullable<Json>
        }
        Update: {
          created_at?: string
          exercise_id?: string
          id?: string
          student_id?: string
          updated_at?: string
          valores?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "student_exercise_adjustments_exercise_id_fkey"
            columns: ["exercise_id"]
            isOneToOne: false
            referencedRelation: "exercises"
            referencedColumns: ["id"]
          },
        ]
      }
      student_followups: {
        Row: {
          admin_id: string
          created_at: string
          id: string
          last_contacted_at: string | null
          note: string | null
          snoozed_until: string | null
          status: string
          student_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          admin_id: string
          created_at?: string
          id?: string
          last_contacted_at?: string | null
          note?: string | null
          snoozed_until?: string | null
          status?: string
          student_id: string
          updated_at?: string
        }
        Update: {
          admin_id?: string
          created_at?: string
          id?: string
          last_contacted_at?: string | null
          note?: string | null
          snoozed_until?: string | null
          status?: string
          student_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      student_free_meal_uses: {
        Row: {
          created_at: string
          id: string
          meal_index: number | null
          meal_name: string
          student_id: string
          used_on: string
          week_start: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          meal_index?: number | null
          meal_name?: string
          student_id: string
          used_on: string
          week_start: string
        }
        Update: {
          created_at?: string
          id?: string
          meal_index?: number | null
          meal_name?: string
          student_id?: string
          used_on?: string
          week_start?: string
        }
        Relationships: []
      }
      student_load_increments: {
        Row: {
          created_at: string
          created_by: string | null
          exercise_id: string | null
          exercise_key: string
          exercise_name: string
          id: string
          increment_kg: number
          note: string | null
          student_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          exercise_id?: string | null
          exercise_key: string
          exercise_name: string
          id?: string
          increment_kg: number
          note?: string | null
          student_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          exercise_id?: string | null
          exercise_key?: string
          exercise_name?: string
          id?: string
          increment_kg?: number
          note?: string | null
          student_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "student_load_increments_exercise_id_fkey"
            columns: ["exercise_id"]
            isOneToOne: false
            referencedRelation: "exercises"
            referencedColumns: ["id"]
          },
        ]
      }
      student_monthly_xp: {
        Row: {
          breakdown: NonNullable<Json>
          closed_at: string
          level: string
          month: string
          student_id: string
          xp: number
        }
        ComputedFields: never
        Insert: {
          breakdown?: NonNullable<Json>
          closed_at?: string
          level?: string
          month: string
          student_id: string
          xp?: number
        }
        Update: {
          breakdown?: NonNullable<Json>
          closed_at?: string
          level?: string
          month?: string
          student_id?: string
          xp?: number
        }
        Relationships: []
      }
      students_profile: {
        Row: {
          access_status: string
          altura: number | null
          app_language: string | null
          ativo: boolean
          camera_depth_level: string
          created_at: string
          data_nascimento: string | null
          dias_treino_semana: number | null
          fotos: string[] | null
          free_meal_blocked: boolean
          id: string
          last_active_at: string | null
          lesoes: string | null
          local_treino: string | null
          low_cost: boolean
          objetivo: string | null
          observacoes: string | null
          peso_inicial: number | null
          premium_camera: boolean
          premium_scale: boolean
          presencial: boolean
          raca: string | null
          restricoes: string | null
          sexo: string | null
          suspended_at: string | null
          suspended_by: string | null
          suspension_reason: string | null
          tempo_treino: string | null
          updated_at: string
          user_id: string
          voice_motivation_enabled: boolean
          voice_name: string | null
        }
        ComputedFields: never
        Insert: {
          access_status?: string
          altura?: number | null
          app_language?: string | null
          ativo?: boolean
          camera_depth_level?: string
          created_at?: string
          data_nascimento?: string | null
          dias_treino_semana?: number | null
          fotos?: string[] | null
          free_meal_blocked?: boolean
          id?: string
          last_active_at?: string | null
          lesoes?: string | null
          local_treino?: string | null
          low_cost?: boolean
          objetivo?: string | null
          observacoes?: string | null
          peso_inicial?: number | null
          premium_camera?: boolean
          premium_scale?: boolean
          presencial?: boolean
          raca?: string | null
          restricoes?: string | null
          sexo?: string | null
          suspended_at?: string | null
          suspended_by?: string | null
          suspension_reason?: string | null
          tempo_treino?: string | null
          updated_at?: string
          user_id: string
          voice_motivation_enabled?: boolean
          voice_name?: string | null
        }
        Update: {
          access_status?: string
          altura?: number | null
          app_language?: string | null
          ativo?: boolean
          camera_depth_level?: string
          created_at?: string
          data_nascimento?: string | null
          dias_treino_semana?: number | null
          fotos?: string[] | null
          free_meal_blocked?: boolean
          id?: string
          last_active_at?: string | null
          lesoes?: string | null
          local_treino?: string | null
          low_cost?: boolean
          objetivo?: string | null
          observacoes?: string | null
          peso_inicial?: number | null
          premium_camera?: boolean
          premium_scale?: boolean
          presencial?: boolean
          raca?: string | null
          restricoes?: string | null
          sexo?: string | null
          suspended_at?: string | null
          suspended_by?: string | null
          suspension_reason?: string | null
          tempo_treino?: string | null
          updated_at?: string
          user_id?: string
          voice_motivation_enabled?: boolean
          voice_name?: string | null
        }
        Relationships: []
      }
      tabata_sessions: {
        Row: {
          completed_at: string | null
          completed_blocks: number
          completed_rounds: number
          created_at: string
          current_phase: string | null
          duration_seconds: number
          id: string
          kcal_estimate: number | null
          plan_id: string | null
          rpe: number | null
          session_state: NonNullable<Json>
          started_at: string
          status: string
          student_id: string
          tabata_name: string | null
          total_blocks: number
          total_pause_ms: number
          total_rounds: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          completed_blocks?: number
          completed_rounds?: number
          created_at?: string
          current_phase?: string | null
          duration_seconds?: number
          id: string
          kcal_estimate?: number | null
          plan_id?: string | null
          rpe?: number | null
          session_state?: NonNullable<Json>
          started_at: string
          status?: string
          student_id: string
          tabata_name?: string | null
          total_blocks?: number
          total_pause_ms?: number
          total_rounds?: number
          updated_at?: string
        }
        Update: {
          completed_at?: string | null
          completed_blocks?: number
          completed_rounds?: number
          created_at?: string
          current_phase?: string | null
          duration_seconds?: number
          id?: string
          kcal_estimate?: number | null
          plan_id?: string | null
          rpe?: number | null
          session_state?: NonNullable<Json>
          started_at?: string
          status?: string
          student_id?: string
          tabata_name?: string | null
          total_blocks?: number
          total_pause_ms?: number
          total_rounds?: number
          updated_at?: string
        }
        Relationships: []
      }
      training_methods: {
        Row: {
          active: boolean
          category: string | null
          created_at: string
          default_parameters: Json | null
          description: string | null
          fatigue_score: number | null
          id: string
          min_level: string | null
          name: string
          requires_professional_supervision: boolean
          requires_special_equipment: boolean
          safety_notes: string[] | null
          slug: string
          technical_risk_score: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          category?: string | null
          created_at?: string
          default_parameters?: Json | null
          description?: string | null
          fatigue_score?: number | null
          id?: string
          min_level?: string | null
          name: string
          requires_professional_supervision?: boolean
          requires_special_equipment?: boolean
          safety_notes?: string[] | null
          slug: string
          technical_risk_score?: number | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          category?: string | null
          created_at?: string
          default_parameters?: Json | null
          description?: string | null
          fatigue_score?: number | null
          id?: string
          min_level?: string | null
          name?: string
          requires_professional_supervision?: boolean
          requires_special_equipment?: boolean
          safety_notes?: string[] | null
          slug?: string
          technical_risk_score?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      video_requests: {
        Row: {
          created_at: string
          exercise_key: string
          exercise_name: string
          fulfilled_at: string | null
          id: string
          note: string | null
          requested_by: string | null
          student_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          exercise_key: string
          exercise_name: string
          fulfilled_at?: string | null
          id?: string
          note?: string | null
          requested_by?: string | null
          student_id: string
        }
        Update: {
          created_at?: string
          exercise_key?: string
          exercise_name?: string
          fulfilled_at?: string | null
          id?: string
          note?: string | null
          requested_by?: string | null
          student_id?: string
        }
        Relationships: []
      }
      vitals: {
        Row: {
          assessment_id: string
          fc_repouso: number | null
          glicemia: number | null
          id: string
          observacoes: string | null
          pressao: string | null
          spo2: number | null
        }
        ComputedFields: never
        Insert: {
          assessment_id: string
          fc_repouso?: number | null
          glicemia?: number | null
          id?: string
          observacoes?: string | null
          pressao?: string | null
          spo2?: number | null
        }
        Update: {
          assessment_id?: string
          fc_repouso?: number | null
          glicemia?: number | null
          id?: string
          observacoes?: string | null
          pressao?: string | null
          spo2?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "vitals_assessment_id_fkey"
            columns: ["assessment_id"]
            isOneToOne: true
            referencedRelation: "assessments"
            referencedColumns: ["id"]
          },
        ]
      }
      weekly_progression_contacts: {
        Row: {
          admin_id: string
          created_at: string | null
          id: string
          sent_at: string | null
          student_id: string
          updated_at: string | null
          week_start: string
          whatsapp_opened_at: string | null
        }
        ComputedFields: never
        Insert: {
          admin_id: string
          created_at?: string | null
          id?: string
          sent_at?: string | null
          student_id: string
          updated_at?: string | null
          week_start: string
          whatsapp_opened_at?: string | null
        }
        Update: {
          admin_id?: string
          created_at?: string | null
          id?: string
          sent_at?: string | null
          student_id?: string
          updated_at?: string | null
          week_start?: string
          whatsapp_opened_at?: string | null
        }
        Relationships: []
      }
      weekly_training_coaching_actions: {
        Row: {
          action_type: string
          admin_id: string
          completed_at: string | null
          created_at: string
          exercise_name: string
          id: string
          message: string | null
          plan_id: string | null
          status: string
          student_id: string
          updated_at: string
          week_start: string
        }
        ComputedFields: never
        Insert: {
          action_type: string
          admin_id: string
          completed_at?: string | null
          created_at?: string
          exercise_name: string
          id?: string
          message?: string | null
          plan_id?: string | null
          status?: string
          student_id: string
          updated_at?: string
          week_start: string
        }
        Update: {
          action_type?: string
          admin_id?: string
          completed_at?: string | null
          created_at?: string
          exercise_name?: string
          id?: string
          message?: string | null
          plan_id?: string | null
          status?: string
          student_id?: string
          updated_at?: string
          week_start?: string
        }
        Relationships: []
      }
      weight_logs: {
        Row: {
          created_at: string
          data: string
          id: string
          observacao: string | null
          peso: number
          student_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data?: string
          id?: string
          observacao?: string | null
          peso: number
          student_id: string
        }
        Update: {
          created_at?: string
          data?: string
          id?: string
          observacao?: string | null
          peso?: number
          student_id?: string
        }
        Relationships: []
      }
      workout_checkins: {
        Row: {
          completed_at: string | null
          created_at: string
          dores: string | null
          duracao_percebida: string | null
          energia: string | null
          exercicios_incomodo: string | null
          expires_at: string | null
          falta_tempo: boolean | null
          id: string
          intensidade_percebida: string | null
          motivacao: string | null
          observacoes: string | null
          recuperacao: string | null
          requested_at: string
          status: string
          student_id: string
          trigger_source: string | null
          updated_at: string
          workout_plan_id: string | null
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string
          dores?: string | null
          duracao_percebida?: string | null
          energia?: string | null
          exercicios_incomodo?: string | null
          expires_at?: string | null
          falta_tempo?: boolean | null
          id?: string
          intensidade_percebida?: string | null
          motivacao?: string | null
          observacoes?: string | null
          recuperacao?: string | null
          requested_at?: string
          status?: string
          student_id: string
          trigger_source?: string | null
          updated_at?: string
          workout_plan_id?: string | null
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          dores?: string | null
          duracao_percebida?: string | null
          energia?: string | null
          exercicios_incomodo?: string | null
          expires_at?: string | null
          falta_tempo?: boolean | null
          id?: string
          intensidade_percebida?: string | null
          motivacao?: string | null
          observacoes?: string | null
          recuperacao?: string | null
          requested_at?: string
          status?: string
          student_id?: string
          trigger_source?: string | null
          updated_at?: string
          workout_plan_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "workout_checkins_workout_plan_id_fkey"
            columns: ["workout_plan_id"]
            isOneToOne: false
            referencedRelation: "ai_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      workout_plan_versions: {
        Row: {
          archived_at: string | null
          conteudo: string
          created_at: string
          fase: string | null
          generated_by: string
          id: string
          plan_id: string
          previous_version_id: string | null
          published_at: string | null
          reason_summary: string | null
          snapshot_json: NonNullable<Json>
          status: string
          student_id: string
          titulo: string
          version_number: number
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          conteudo: string
          created_at?: string
          fase?: string | null
          generated_by?: string
          id?: string
          plan_id: string
          previous_version_id?: string | null
          published_at?: string | null
          reason_summary?: string | null
          snapshot_json?: NonNullable<Json>
          status?: string
          student_id: string
          titulo: string
          version_number: number
        }
        Update: {
          archived_at?: string | null
          conteudo?: string
          created_at?: string
          fase?: string | null
          generated_by?: string
          id?: string
          plan_id?: string
          previous_version_id?: string | null
          published_at?: string | null
          reason_summary?: string | null
          snapshot_json?: NonNullable<Json>
          status?: string
          student_id?: string
          titulo?: string
          version_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "workout_plan_versions_previous_version_id_fkey"
            columns: ["previous_version_id"]
            isOneToOne: false
            referencedRelation: "workout_plan_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      workout_prescription_edits: {
        Row: {
          action_origin: string
          after_json: NonNullable<Json>
          before_json: NonNullable<Json>
          changes: NonNullable<Json>
          context_snapshot: NonNullable<Json>
          created_at: string
          cycle_key: string | null
          exclude_from_profile: boolean
          id: string
          plan_id: string
          plan_version: number | null
          professor_id: string
          source: string
          student_id: string
        }
        ComputedFields: never
        Insert: {
          action_origin?: string
          after_json: NonNullable<Json>
          before_json: NonNullable<Json>
          changes: NonNullable<Json>
          context_snapshot?: NonNullable<Json>
          created_at?: string
          cycle_key?: string | null
          exclude_from_profile?: boolean
          id?: string
          plan_id: string
          plan_version?: number | null
          professor_id: string
          source: string
          student_id: string
        }
        Update: {
          action_origin?: string
          after_json?: NonNullable<Json>
          before_json?: NonNullable<Json>
          changes?: NonNullable<Json>
          context_snapshot?: NonNullable<Json>
          created_at?: string
          cycle_key?: string | null
          exclude_from_profile?: boolean
          id?: string
          plan_id?: string
          plan_version?: number | null
          professor_id?: string
          source?: string
          student_id?: string
        }
        Relationships: []
      }
      workout_renewal_analysis: {
        Row: {
          adherence_score: number | null
          alternatives_considered: string[] | null
          applied: boolean
          applied_at: string | null
          avg_rpe: number | null
          completion_rate: number | null
          confidence_score: number | null
          context_snapshot: NonNullable<Json>
          created_at: string
          data_quality: string
          days_remaining: number
          decision_type: string | null
          draft_plan_id: string | null
          fatigue_signal: string | null
          frequency_adjustment_data: Json | null
          id: string
          load_progression: string | null
          monotony_risk: string | null
          plan_id: string
          priority: string | null
          rationale: string
          registration_quality: string | null
          reps_progression: string | null
          session_frequency: number | null
          sessions_finished: number | null
          sessions_started: number | null
          student_id: string
          suggested_action: string
          summary_reason: string | null
          total_logs_count: number | null
          volume_analysis: Json | null
          volume_trend: string | null
        }
        ComputedFields: never
        Insert: {
          adherence_score?: number | null
          alternatives_considered?: string[] | null
          applied?: boolean
          applied_at?: string | null
          avg_rpe?: number | null
          completion_rate?: number | null
          confidence_score?: number | null
          context_snapshot?: NonNullable<Json>
          created_at?: string
          data_quality?: string
          days_remaining: number
          decision_type?: string | null
          draft_plan_id?: string | null
          fatigue_signal?: string | null
          frequency_adjustment_data?: Json | null
          id?: string
          load_progression?: string | null
          monotony_risk?: string | null
          plan_id: string
          priority?: string | null
          rationale: string
          registration_quality?: string | null
          reps_progression?: string | null
          session_frequency?: number | null
          sessions_finished?: number | null
          sessions_started?: number | null
          student_id: string
          suggested_action: string
          summary_reason?: string | null
          total_logs_count?: number | null
          volume_analysis?: Json | null
          volume_trend?: string | null
        }
        Update: {
          adherence_score?: number | null
          alternatives_considered?: string[] | null
          applied?: boolean
          applied_at?: string | null
          avg_rpe?: number | null
          completion_rate?: number | null
          confidence_score?: number | null
          context_snapshot?: NonNullable<Json>
          created_at?: string
          data_quality?: string
          days_remaining?: number
          decision_type?: string | null
          draft_plan_id?: string | null
          fatigue_signal?: string | null
          frequency_adjustment_data?: Json | null
          id?: string
          load_progression?: string | null
          monotony_risk?: string | null
          plan_id?: string
          priority?: string | null
          rationale?: string
          registration_quality?: string | null
          reps_progression?: string | null
          session_frequency?: number | null
          sessions_finished?: number | null
          sessions_started?: number | null
          student_id?: string
          suggested_action?: string
          summary_reason?: string | null
          total_logs_count?: number | null
          volume_analysis?: Json | null
          volume_trend?: string | null
        }
        Relationships: []
      }
      workout_sessions: {
        Row: {
          avg_rpe: number | null
          calendar_event_id: string | null
          completed_at: string | null
          completed_at_real: string | null
          completion_score: number | null
          completion_source: string | null
          counts_as_workout: boolean
          created_at: string
          day_name: string | null
          duration_minutes: number
          executed_by: string | null
          exercises_completed: number
          id: string
          last_active_at: string | null
          paired_student_id: string | null
          phase: string | null
          plan_id: string | null
          session_mode: string | null
          session_state: Json | null
          source: string | null
          started_at: string | null
          started_at_real: string | null
          status: string
          student_id: string
          total_exercises: number
          total_sets: number | null
          total_volume_kg: number | null
          updated_at: string
          workout_count_repair_snapshot: Json | null
        }
        ComputedFields: never
        Insert: {
          avg_rpe?: number | null
          calendar_event_id?: string | null
          completed_at?: string | null
          completed_at_real?: string | null
          completion_score?: number | null
          completion_source?: string | null
          counts_as_workout?: boolean
          created_at?: string
          day_name?: string | null
          duration_minutes?: number
          executed_by?: string | null
          exercises_completed?: number
          id?: string
          last_active_at?: string | null
          paired_student_id?: string | null
          phase?: string | null
          plan_id?: string | null
          session_mode?: string | null
          session_state?: Json | null
          source?: string | null
          started_at?: string | null
          started_at_real?: string | null
          status?: string
          student_id: string
          total_exercises?: number
          total_sets?: number | null
          total_volume_kg?: number | null
          updated_at?: string
          workout_count_repair_snapshot?: Json | null
        }
        Update: {
          avg_rpe?: number | null
          calendar_event_id?: string | null
          completed_at?: string | null
          completed_at_real?: string | null
          completion_score?: number | null
          completion_source?: string | null
          counts_as_workout?: boolean
          created_at?: string
          day_name?: string | null
          duration_minutes?: number
          executed_by?: string | null
          exercises_completed?: number
          id?: string
          last_active_at?: string | null
          paired_student_id?: string | null
          phase?: string | null
          plan_id?: string | null
          session_mode?: string | null
          session_state?: Json | null
          source?: string | null
          started_at?: string | null
          started_at_real?: string | null
          status?: string
          student_id?: string
          total_exercises?: number
          total_sets?: number | null
          total_volume_kg?: number | null
          updated_at?: string
          workout_count_repair_snapshot?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "workout_sessions_paired_student_id_fkey"
            columns: ["paired_student_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      workout_templates: {
        Row: {
          conteudo: string
          conteudo_json: Json | null
          created_at: string
          descricao: string | null
          fase: string | null
          id: string
          main_exercises_count: number | null
          mobility_count: number | null
          nome: string
          owner_id: string
          source_plan_id: string | null
          source_student_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          conteudo: string
          conteudo_json?: Json | null
          created_at?: string
          descricao?: string | null
          fase?: string | null
          id?: string
          main_exercises_count?: number | null
          mobility_count?: number | null
          nome: string
          owner_id: string
          source_plan_id?: string | null
          source_student_id?: string | null
          updated_at?: string
        }
        Update: {
          conteudo?: string
          conteudo_json?: Json | null
          created_at?: string
          descricao?: string | null
          fase?: string | null
          id?: string
          main_exercises_count?: number | null
          mobility_count?: number | null
          nome?: string
          owner_id?: string
          source_plan_id?: string | null
          source_student_id?: string | null
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      workout_progression_logs: {
        Row: {
          created_at: string | null
          day_name: string | null
          exercise_name: string | null
          exercise_slot_id: string | null
          id: string | null
          muscle_group: string | null
          performed_at: string | null
          phase: string | null
          reps: number | null
          rir: number | null
          rpe: number | null
          session_id: string | null
          set_number: number | null
          set_type: string | null
          source: string | null
          student_id: string | null
          sub_records: Json | null
          training_method: string | null
          weight_kg: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          day_name?: string | null
          exercise_name?: string | null
          exercise_slot_id?: string | null
          id?: string | null
          muscle_group?: string | null
          performed_at?: string | null
          phase?: string | null
          reps?: number | null
          rir?: number | null
          rpe?: number | null
          session_id?: string | null
          set_number?: number | null
          set_type?: string | null
          source?: string | null
          student_id?: string | null
          sub_records?: Json | null
          training_method?: string | null
          weight_kg?: number | null
        }
        Update: {
          created_at?: string | null
          day_name?: string | null
          exercise_name?: string | null
          exercise_slot_id?: string | null
          id?: string | null
          muscle_group?: string | null
          performed_at?: string | null
          phase?: string | null
          reps?: number | null
          rir?: number | null
          rpe?: number | null
          session_id?: string | null
          set_number?: number | null
          set_type?: string | null
          source?: string | null
          student_id?: string | null
          sub_records?: Json | null
          training_method?: string | null
          weight_kg?: number | null
        }
        Relationships: []
      }
    }
    Functions: {
      admin_xp_ranking: {
        Args: { _month?: string }
        Returns: {
          benefit_level: string
          level: string
          level_streak: number
          level_streak_level: string
          nome: string
          plat_streak: number
          student_id: string
          xp: number
        }[]
      }
      approve_coach_voice_take: {
        Args: { _take_id: string }
        Returns: undefined
      }
      approve_exercise_metadata_suggestion: {
        Args: {
          _fields?: string[]
          _override_confidences?: Json
          _overrides?: Json
          _suggestion_id: string
        }
        Returns: {
          ajustes: string[] | null
          axial_load: string | null
          balance_requirement: string | null
          contraindications: string[] | null
          created_at: string
          equipment_type: string | null
          exercise_class: string | null
          fatigue_cost: string | null
          ginasio: string | null
          grupo_muscular: string
          grupos_musculares: string[]
          id: string
          imagem_loop_url: string | null
          imagem_url: string | null
          lumbar_load: string | null
          metadata_confidence: number | null
          metadata_field_confidence: Json | null
          metadata_field_source: Json | null
          metadata_field_verified: Json | null
          metadata_reviewed_at: string | null
          metadata_reviewed_by: string | null
          metadata_source: string | null
          metadata_status: string | null
          metadata_version: number | null
          movement_pattern: string | null
          nome: string
          primary_muscles: string[] | null
          requires_load_logging: boolean
          safe_to_failure: boolean | null
          secondary_muscles: string[] | null
          stability_level: string | null
          technical_complexity: string | null
          video_embed: string | null
        }
        SetofOptions: {
          from: "*"
          to: "exercises"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      benefit_level_for: {
        Args: { _month: string; _student: string }
        Returns: string
      }
      close_idle_real_workouts: {
        Args: { _new?: boolean; _student?: string }
        Returns: number
      }
      close_xp_month: { Args: { _month: string }; Returns: number }
      coach_voice_approved: {
        Args: Record<PropertyKey, never>
        Returns: {
          file_path: string
          phrase_key: string
        }[]
      }
      coach_voice_clips: {
        Args: { _student_id?: string }
        Returns: {
          file_path: string
          frequencia: string
          momento: string
          phrase_key: string
          texto: string
          tipo: string
        }[]
      }
      coach_voice_motivation_enabled: {
        Args: { _student_id?: string }
        Returns: boolean
      }
      coach_voice_name_phrases_enabled: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      compute_student_month_xp: {
        Args: { _month: string; _student: string }
        Returns: Json
      }
      consultoria_plan_summaries: {
        Args: { _student_ids: string[] }
        Returns: {
          created_at: string
          published_at: string
          student_id: string
          tipo: string
          titulo: string
          treino_days: number
        }[]
      }
      consultoria_workout_counts: {
        Args: { _since: string; _student_ids: string[] }
        Returns: {
          student_id: string
          workouts_30d: number
        }[]
      }
      estimate_calibration_samples: {
        Args: { _food_keys: string[] }
        Returns: {
          food_key: string
          ratio: number
          scope: string
        }[]
      }
      evaluate_metadata_completeness: {
        Args: { _exercise_id: string }
        Returns: Json
      }
      flush_real_workout_snapshot: { Args: { _id: string }; Returns: undefined }
      generate_recurring_charges: {
        Args: { _reference_month: string }
        Returns: number
      }
      has_premium_camera: { Args: { _user_id: string }; Returns: boolean }
      has_premium_scale: { Args: { _user_id: string }; Returns: boolean }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      import_meal_bank: {
        Args: {
          _aliases: Json
          _deactivate_codes: string[]
          _foods: Json
          _meals: Json
        }
        Returns: Json
      }
      normalize_camera_depth_level: { Args: { _v: string }; Returns: string }
      publish_diet_plan_atomic: {
        Args: {
          p_expected_revision: number
          p_final_markdown: string
          p_final_plan: Json
          p_final_protocols: Json
          p_food_assertions: Json
          p_plan_id: string
        }
        Returns: Json
      }
      publish_diet_plan_atomic_actor: {
        Args: {
          p_actor_id: string
          p_expected_revision: number
          p_final_markdown: string
          p_final_plan: Json
          p_final_protocols: Json
          p_food_assertions: Json
          p_plan_id: string
        }
        Returns: Json
      }
      publish_diet_plan_atomic_office: {
        Args: {
          p_actor: string
          p_expected_revision: number
          p_final_markdown: string
          p_final_plan: Json
          p_final_protocols: Json
          p_food_assertions: Json
          p_plan_id: string
        }
        Returns: Json
      }
      reactivate_student_access: {
        Args: { _user_id: string }
        Returns: {
          access_status: string
          altura: number | null
          app_language: string | null
          ativo: boolean
          camera_depth_level: string
          created_at: string
          data_nascimento: string | null
          dias_treino_semana: number | null
          fotos: string[] | null
          free_meal_blocked: boolean
          id: string
          last_active_at: string | null
          lesoes: string | null
          local_treino: string | null
          low_cost: boolean
          objetivo: string | null
          observacoes: string | null
          peso_inicial: number | null
          premium_camera: boolean
          premium_scale: boolean
          presencial: boolean
          raca: string | null
          restricoes: string | null
          sexo: string | null
          suspended_at: string | null
          suspended_by: string | null
          suspension_reason: string | null
          tempo_treino: string | null
          updated_at: string
          user_id: string
          voice_motivation_enabled: boolean
          voice_name: string | null
        }
        SetofOptions: {
          from: "*"
          to: "students_profile"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      real_workout_duration_seconds: {
        Args: {
          _active: string
          _completed: string
          _first: string
          _last: string
          _start: string
        }
        Returns: number
      }
      real_workout_set_volume: {
        Args: { _parts: Json; _reps: number; _weight: number }
        Returns: number
      }
      reject_exercise_metadata_suggestion: {
        Args: { _reason: string; _suggestion_id: string }
        Returns: {
          applied_metadata: Json | null
          approval_type: string | null
          approved_fields: string[] | null
          classifier_run_id: string | null
          classifier_version: string | null
          confidence: number | null
          created_at: string
          exercise_id: string
          field_confidence: Json | null
          id: string
          matched_rules: string[] | null
          partially_approved_at: string | null
          proposed_metadata: NonNullable<Json>
          reasoning: string | null
          rejection_reason: string | null
          remaining_fields: string[] | null
          reviewed_at: string | null
          reviewed_by: string | null
          reviewer_changes: Json | null
          rules_version: string | null
          source: string | null
          status: string
        }
        SetofOptions: {
          from: "*"
          to: "exercise_metadata_suggestions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      run_inactivity_suspension: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      save_human_first_review: {
        Args: {
          _action: string
          _change_reason?: string
          _changed_fields?: string[]
          _classifier_run_id: string
          _evidence: Json
          _exercise_id: string
          _expected_version: number
          _field_notes: Json
          _field_review_status: Json
          _pilot_selection_id: string
          _reviewed_metadata: Json
          _reviewer_kind: string
          _server_vocabulary_version: string
          _vocabulary_version: string
        }
        Returns: {
          changed_fields: string[]
          diff: Json
          id: string
          is_current: boolean
          previous_review_version: number
          review_version: number
          reviewed_at: string
          status: string
        }[]
      }
      set_logs_since: {
        Args: { _compact?: boolean; _since: string; _student_ids: string[] }
        Returns: Json
      }
      set_my_app_language: { Args: { _language: string }; Returns: undefined }
      student_access_heartbeat: {
        Args: Record<PropertyKey, never>
        Returns: {
          access_status: string
          last_active_at: string
          suspended_at: string
          suspension_reason: string
        }[]
      }
      student_last_activity: { Args: { _uid: string }; Returns: string }
      student_xp_status: { Args: { _student?: string }; Returns: Json }
      student_year_recap: {
        Args: { _student?: string; _year?: number }
        Returns: Json
      }
      suspend_student_access: {
        Args: { _user_id: string }
        Returns: {
          access_status: string
          altura: number | null
          app_language: string | null
          ativo: boolean
          camera_depth_level: string
          created_at: string
          data_nascimento: string | null
          dias_treino_semana: number | null
          fotos: string[] | null
          free_meal_blocked: boolean
          id: string
          last_active_at: string | null
          lesoes: string | null
          local_treino: string | null
          low_cost: boolean
          objetivo: string | null
          observacoes: string | null
          peso_inicial: number | null
          premium_camera: boolean
          premium_scale: boolean
          presencial: boolean
          raca: string | null
          restricoes: string | null
          sexo: string | null
          suspended_at: string | null
          suspended_by: string | null
          suspension_reason: string | null
          tempo_treino: string | null
          updated_at: string
          user_id: string
          voice_motivation_enabled: boolean
          voice_name: string | null
        }
        SetofOptions: {
          from: "*"
          to: "students_profile"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      workout_count_metrics: {
        Args: { _id: string }
        Returns: {
          exercises: number
          last_set: string
          minutes: number
          qualifies: boolean
          sets: number
          volume: number
        }[]
      }
      xp_level: { Args: { _xp: number }; Returns: string }
      xp_month_streaks: {
        Args: { _month: string; _student: string }
        Returns: Json
      }
    }
    Enums: {
      app_role: "admin" | "aluno"
      calendar_attendance_status:
        | "pendente"
        | "confirmado"
        | "cancelado"
        | "falta"
        | "falta_justificada"
        | "presente"
        | "atrasado"
      calendar_event_status:
        | "confirmado"
        | "pendente"
        | "cancelado"
        | "reagendado"
        | "concluido"
        | "falta"
        | "falta_justificada"
      calendar_event_type:
        | "personal_presencial"
        | "aula_fixa_semanal"
        | "aula_avulsa"
        | "atendimento_ginasio"
        | "avaliacao_fisica"
        | "checkin"
        | "consultoria_online"
        | "aula_grupo"
        | "outro"
      calendar_notification_type:
        | "student_day_before"
        | "student_15min_before"
        | "admin_day_before"
        | "admin_15min_before"
        | "student_confirmed"
        | "student_cancelled"
        | "student_late"
      credit_action_type:
        | "add_credit"
        | "use_credit"
        | "refund_credit"
        | "manual_adjustment"
        | "expire_credit"
        | "package_created"
        | "class_used"
        | "class_refunded"
        | "package_expired"
        | "package_renewed"
      financial_alert_type:
        | "pagamento_vencido"
        | "pagamento_pendente"
        | "1_aula_restante"
        | "2_aulas_restantes"
        | "sem_pacote_ativo"
        | "pacote_vencido"
        | "mensalidade_vencer_3d"
        | "mensalidade_vencida"
      package_status:
        | "ativo"
        | "expirado"
        | "cancelado"
        | "renovado"
        | "pausado"
        | "esgotado"
      payment_method:
        | "mbway"
        | "transferencia"
        | "dinheiro"
        | "cartao"
        | "stripe"
        | "outro"
      payment_status:
        | "pago"
        | "pendente"
        | "vencido"
        | "parcial"
        | "cancelado"
        | "reembolsado"
      payment_type:
        | "consultoria_online"
        | "pacote_aulas"
        | "aula_avulsa"
        | "avaliacao_fisica"
        | "plano_hibrido"
        | "outro"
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
      app_role: ["admin", "aluno"],
      calendar_attendance_status: [
        "pendente",
        "confirmado",
        "cancelado",
        "falta",
        "falta_justificada",
        "presente",
        "atrasado",
      ],
      calendar_event_status: [
        "confirmado",
        "pendente",
        "cancelado",
        "reagendado",
        "concluido",
        "falta",
        "falta_justificada",
      ],
      calendar_event_type: [
        "personal_presencial",
        "aula_fixa_semanal",
        "aula_avulsa",
        "atendimento_ginasio",
        "avaliacao_fisica",
        "checkin",
        "consultoria_online",
        "aula_grupo",
        "outro",
      ],
      calendar_notification_type: [
        "student_day_before",
        "student_15min_before",
        "admin_day_before",
        "admin_15min_before",
        "student_confirmed",
        "student_cancelled",
        "student_late",
      ],
      credit_action_type: [
        "add_credit",
        "use_credit",
        "refund_credit",
        "manual_adjustment",
        "expire_credit",
        "package_created",
        "class_used",
        "class_refunded",
        "package_expired",
        "package_renewed",
      ],
      financial_alert_type: [
        "pagamento_vencido",
        "pagamento_pendente",
        "1_aula_restante",
        "2_aulas_restantes",
        "sem_pacote_ativo",
        "pacote_vencido",
        "mensalidade_vencer_3d",
        "mensalidade_vencida",
      ],
      package_status: [
        "ativo",
        "expirado",
        "cancelado",
        "renovado",
        "pausado",
        "esgotado",
      ],
      payment_method: [
        "mbway",
        "transferencia",
        "dinheiro",
        "cartao",
        "stripe",
        "outro",
      ],
      payment_status: [
        "pago",
        "pendente",
        "vencido",
        "parcial",
        "cancelado",
        "reembolsado",
      ],
      payment_type: [
        "consultoria_online",
        "pacote_aulas",
        "aula_avulsa",
        "avaliacao_fisica",
        "plano_hibrido",
        "outro",
      ],
    },
  },
} as const
