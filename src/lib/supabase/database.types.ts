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
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      audit_logs: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          data: NonNullable<Json>
          entity_id: string | null
          entity_type: string
          id: number
          pharmacy_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          data?: NonNullable<Json>
          entity_id?: string | null
          entity_type: string
          id?: never
          pharmacy_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          data?: NonNullable<Json>
          entity_id?: string | null
          entity_type?: string
          id?: never
          pharmacy_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_logs_pharmacy_id_fkey"
            columns: ["pharmacy_id"]
            isOneToOne: false
            referencedRelation: "pharmacies"
            referencedColumns: ["id"]
          },
        ]
      }
      branches: {
        Row: {
          address: string | null
          city: string | null
          code: string
          created_at: string
          id: string
          is_main: boolean
          name: string
          pharmacy_id: string
          phone: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          city?: string | null
          code: string
          created_at?: string
          id?: string
          is_main?: boolean
          name: string
          pharmacy_id: string
          phone?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          address?: string | null
          city?: string | null
          code?: string
          created_at?: string
          id?: string
          is_main?: boolean
          name?: string
          pharmacy_id?: string
          phone?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "branches_pharmacy_id_fkey"
            columns: ["pharmacy_id"]
            isOneToOne: false
            referencedRelation: "pharmacies"
            referencedColumns: ["id"]
          },
        ]
      }
      cash_registers: {
        Row: {
          branch_id: string
          created_at: string
          id: string
          name: string
          pharmacy_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          created_at?: string
          id?: string
          name: string
          pharmacy_id: string
          status?: string
        }
        Update: {
          branch_id?: string
          created_at?: string
          id?: string
          name?: string
          pharmacy_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "cash_registers_branch_id_pharmacy_id_fkey"
            columns: ["branch_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "pharmacy_id"]
          },
        ]
      }
      cash_session_balances: {
        Row: {
          counted_amount: number | null
          currency: string
          difference: number | null
          expected_amount: number | null
          opening_amount: number
          pharmacy_id: string
          session_id: string
        }
        ComputedFields: never
        Insert: {
          counted_amount?: number | null
          currency: string
          difference?: never
          expected_amount?: number | null
          opening_amount?: number
          pharmacy_id: string
          session_id: string
        }
        Update: {
          counted_amount?: number | null
          currency?: string
          difference?: never
          expected_amount?: number | null
          opening_amount?: number
          pharmacy_id?: string
          session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cash_session_balances_session_id_pharmacy_id_fkey"
            columns: ["session_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "cash_sessions"
            referencedColumns: ["id", "pharmacy_id"]
          },
        ]
      }
      cash_sessions: {
        Row: {
          branch_id: string
          closed_at: string | null
          closed_by: string | null
          closing_notes: string | null
          id: string
          opened_at: string
          opened_by: string
          pharmacy_id: string
          register_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          closed_at?: string | null
          closed_by?: string | null
          closing_notes?: string | null
          id?: string
          opened_at?: string
          opened_by: string
          pharmacy_id: string
          register_id: string
          status?: string
        }
        Update: {
          branch_id?: string
          closed_at?: string | null
          closed_by?: string | null
          closing_notes?: string | null
          id?: string
          opened_at?: string
          opened_by?: string
          pharmacy_id?: string
          register_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "cash_sessions_branch_id_pharmacy_id_fkey"
            columns: ["branch_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "pharmacy_id"]
          },
          {
            foreignKeyName: "cash_sessions_register_id_pharmacy_id_fkey"
            columns: ["register_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "cash_registers"
            referencedColumns: ["id", "pharmacy_id"]
          },
        ]
      }
      categories: {
        Row: {
          created_at: string
          id: string
          name: string
          parent_id: string | null
          pharmacy_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          parent_id?: string | null
          pharmacy_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          parent_id?: string | null
          pharmacy_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "categories_parent_id_pharmacy_id_fkey"
            columns: ["parent_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id", "pharmacy_id"]
          },
          {
            foreignKeyName: "categories_pharmacy_id_fkey"
            columns: ["pharmacy_id"]
            isOneToOne: false
            referencedRelation: "pharmacies"
            referencedColumns: ["id"]
          },
        ]
      }
      customers: {
        Row: {
          address: string | null
          created_at: string
          credit_limit: number
          email: string | null
          id: string
          name: string
          notes: string | null
          pharmacy_id: string
          phone: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          created_at?: string
          credit_limit?: number
          email?: string | null
          id?: string
          name: string
          notes?: string | null
          pharmacy_id: string
          phone?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          address?: string | null
          created_at?: string
          credit_limit?: number
          email?: string | null
          id?: string
          name?: string
          notes?: string | null
          pharmacy_id?: string
          phone?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "customers_pharmacy_id_fkey"
            columns: ["pharmacy_id"]
            isOneToOne: false
            referencedRelation: "pharmacies"
            referencedColumns: ["id"]
          },
        ]
      }
      document_sequences: {
        Row: {
          doc_type: string
          last_value: number
          period: string
          pharmacy_id: string
        }
        ComputedFields: never
        Insert: {
          doc_type: string
          last_value?: number
          period: string
          pharmacy_id: string
        }
        Update: {
          doc_type?: string
          last_value?: number
          period?: string
          pharmacy_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "document_sequences_pharmacy_id_fkey"
            columns: ["pharmacy_id"]
            isOneToOne: false
            referencedRelation: "pharmacies"
            referencedColumns: ["id"]
          },
        ]
      }
      exchange_rates: {
        Row: {
          created_at: string
          created_by: string | null
          effective_at: string
          from_currency: string
          id: string
          pharmacy_id: string
          rate: number
          to_currency: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          effective_at?: string
          from_currency: string
          id?: string
          pharmacy_id: string
          rate: number
          to_currency: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          effective_at?: string
          from_currency?: string
          id?: string
          pharmacy_id?: string
          rate?: number
          to_currency?: string
        }
        Relationships: [
          {
            foreignKeyName: "exchange_rates_pharmacy_id_fkey"
            columns: ["pharmacy_id"]
            isOneToOne: false
            referencedRelation: "pharmacies"
            referencedColumns: ["id"]
          },
        ]
      }
      expenses: {
        Row: {
          amount: number
          branch_id: string
          cancelled_reason: string | null
          cash_session_id: string | null
          category: string
          created_at: string
          created_by: string
          currency: string
          description: string
          id: string
          paid_at: string
          pharmacy_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          branch_id: string
          cancelled_reason?: string | null
          cash_session_id?: string | null
          category: string
          created_at?: string
          created_by: string
          currency: string
          description: string
          id?: string
          paid_at?: string
          pharmacy_id: string
          status?: string
        }
        Update: {
          amount?: number
          branch_id?: string
          cancelled_reason?: string | null
          cash_session_id?: string | null
          category?: string
          created_at?: string
          created_by?: string
          currency?: string
          description?: string
          id?: string
          paid_at?: string
          pharmacy_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "expenses_branch_id_pharmacy_id_fkey"
            columns: ["branch_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "pharmacy_id"]
          },
          {
            foreignKeyName: "expenses_cash_session_id_pharmacy_id_fkey"
            columns: ["cash_session_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "cash_sessions"
            referencedColumns: ["id", "pharmacy_id"]
          },
        ]
      }
      inventory_items: {
        Row: {
          batch_id: string
          counted_at: string | null
          counted_by: string | null
          counted_quantity: number | null
          difference: number | null
          expected_quantity: number
          id: string
          justification: string | null
          pharmacy_id: string
          product_id: string
          session_id: string
        }
        ComputedFields: never
        Insert: {
          batch_id: string
          counted_at?: string | null
          counted_by?: string | null
          counted_quantity?: number | null
          difference?: never
          expected_quantity: number
          id?: string
          justification?: string | null
          pharmacy_id: string
          product_id: string
          session_id: string
        }
        Update: {
          batch_id?: string
          counted_at?: string | null
          counted_by?: string | null
          counted_quantity?: number | null
          difference?: never
          expected_quantity?: number
          id?: string
          justification?: string | null
          pharmacy_id?: string
          product_id?: string
          session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_items_batch_id_pharmacy_id_fkey"
            columns: ["batch_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "product_batches"
            referencedColumns: ["id", "pharmacy_id"]
          },
          {
            foreignKeyName: "inventory_items_product_id_pharmacy_id_fkey"
            columns: ["product_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id", "pharmacy_id"]
          },
          {
            foreignKeyName: "inventory_items_session_id_pharmacy_id_fkey"
            columns: ["session_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "inventory_sessions"
            referencedColumns: ["id", "pharmacy_id"]
          },
        ]
      }
      inventory_sessions: {
        Row: {
          branch_id: string
          closed_at: string | null
          closed_by: string | null
          id: string
          notes: string | null
          number: string
          pharmacy_id: string
          started_at: string
          started_by: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          closed_at?: string | null
          closed_by?: string | null
          id?: string
          notes?: string | null
          number: string
          pharmacy_id: string
          started_at?: string
          started_by?: string | null
          status?: string
        }
        Update: {
          branch_id?: string
          closed_at?: string | null
          closed_by?: string | null
          id?: string
          notes?: string | null
          number?: string
          pharmacy_id?: string
          started_at?: string
          started_by?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_sessions_branch_id_pharmacy_id_fkey"
            columns: ["branch_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "pharmacy_id"]
          },
          {
            foreignKeyName: "inventory_sessions_pharmacy_id_fkey"
            columns: ["pharmacy_id"]
            isOneToOne: false
            referencedRelation: "pharmacies"
            referencedColumns: ["id"]
          },
        ]
      }
      manufacturers: {
        Row: {
          country: string | null
          created_at: string
          id: string
          name: string
          pharmacy_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          country?: string | null
          created_at?: string
          id?: string
          name: string
          pharmacy_id: string
          updated_at?: string
        }
        Update: {
          country?: string | null
          created_at?: string
          id?: string
          name?: string
          pharmacy_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "manufacturers_pharmacy_id_fkey"
            columns: ["pharmacy_id"]
            isOneToOne: false
            referencedRelation: "pharmacies"
            referencedColumns: ["id"]
          },
        ]
      }
      membership_branches: {
        Row: {
          branch_id: string
          membership_id: string
          pharmacy_id: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          membership_id: string
          pharmacy_id: string
        }
        Update: {
          branch_id?: string
          membership_id?: string
          pharmacy_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "membership_branches_branch_id_pharmacy_id_fkey"
            columns: ["branch_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "pharmacy_id"]
          },
          {
            foreignKeyName: "membership_branches_membership_id_pharmacy_id_fkey"
            columns: ["membership_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "memberships"
            referencedColumns: ["id", "pharmacy_id"]
          },
        ]
      }
      memberships: {
        Row: {
          all_branches: boolean
          created_at: string
          id: string
          invited_by: string | null
          pharmacy_id: string
          role_id: string
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          all_branches?: boolean
          created_at?: string
          id?: string
          invited_by?: string | null
          pharmacy_id: string
          role_id: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          all_branches?: boolean
          created_at?: string
          id?: string
          invited_by?: string | null
          pharmacy_id?: string
          role_id?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "memberships_pharmacy_id_fkey"
            columns: ["pharmacy_id"]
            isOneToOne: false
            referencedRelation: "pharmacies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "memberships_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_reads: {
        Row: {
          notification_id: string
          read_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          notification_id: string
          read_at?: string
          user_id: string
        }
        Update: {
          notification_id?: string
          read_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_reads_notification_id_fkey"
            columns: ["notification_id"]
            isOneToOne: false
            referencedRelation: "notifications"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          body: string | null
          branch_id: string | null
          created_at: string
          data: NonNullable<Json>
          dedupe_key: string | null
          id: string
          pharmacy_id: string | null
          severity: string
          title: string
          type: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          branch_id?: string | null
          created_at?: string
          data?: NonNullable<Json>
          dedupe_key?: string | null
          id?: string
          pharmacy_id?: string | null
          severity?: string
          title: string
          type: string
          user_id?: string | null
        }
        Update: {
          body?: string | null
          branch_id?: string | null
          created_at?: string
          data?: NonNullable<Json>
          dedupe_key?: string | null
          id?: string
          pharmacy_id?: string | null
          severity?: string
          title?: string
          type?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notifications_branch_id_pharmacy_id_fkey"
            columns: ["branch_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "pharmacy_id"]
          },
          {
            foreignKeyName: "notifications_pharmacy_id_fkey"
            columns: ["pharmacy_id"]
            isOneToOne: false
            referencedRelation: "pharmacies"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_methods: {
        Row: {
          code: string
          created_at: string
          currency: string | null
          id: string
          is_active: boolean
          kind: string
          name: string
          pharmacy_id: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          currency?: string | null
          id?: string
          is_active?: boolean
          kind: string
          name: string
          pharmacy_id: string
          sort_order?: number
        }
        Update: {
          code?: string
          created_at?: string
          currency?: string | null
          id?: string
          is_active?: boolean
          kind?: string
          name?: string
          pharmacy_id?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "payment_methods_pharmacy_id_fkey"
            columns: ["pharmacy_id"]
            isOneToOne: false
            referencedRelation: "pharmacies"
            referencedColumns: ["id"]
          },
        ]
      }
      payments: {
        Row: {
          amount: number
          amount_in_sale_currency: number
          cash_session_id: string | null
          created_at: string
          created_by: string
          currency: string
          direction: string
          exchange_rate: number
          id: string
          method_id: string
          pharmacy_id: string
          reference: string | null
          sale_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          amount_in_sale_currency: number
          cash_session_id?: string | null
          created_at?: string
          created_by: string
          currency: string
          direction?: string
          exchange_rate?: number
          id?: string
          method_id: string
          pharmacy_id: string
          reference?: string | null
          sale_id: string
        }
        Update: {
          amount?: number
          amount_in_sale_currency?: number
          cash_session_id?: string | null
          created_at?: string
          created_by?: string
          currency?: string
          direction?: string
          exchange_rate?: number
          id?: string
          method_id?: string
          pharmacy_id?: string
          reference?: string | null
          sale_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payments_cash_session_id_pharmacy_id_fkey"
            columns: ["cash_session_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "cash_sessions"
            referencedColumns: ["id", "pharmacy_id"]
          },
          {
            foreignKeyName: "payments_method_id_pharmacy_id_fkey"
            columns: ["method_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "payment_methods"
            referencedColumns: ["id", "pharmacy_id"]
          },
          {
            foreignKeyName: "payments_sale_id_pharmacy_id_fkey"
            columns: ["sale_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["id", "pharmacy_id"]
          },
        ]
      }
      permissions: {
        Row: {
          code: string
          label: string
          module: string
        }
        ComputedFields: never
        Insert: {
          code: string
          label: string
          module: string
        }
        Update: {
          code?: string
          label?: string
          module?: string
        }
        Relationships: []
      }
      pharmacies: {
        Row: {
          address: string | null
          base_currency: string
          city: string | null
          country_code: string
          created_at: string
          created_by: string | null
          email: string | null
          id: string
          legal_name: string | null
          license_number: string | null
          name: string
          phone: string | null
          secondary_currency: string | null
          settings: NonNullable<Json>
          slug: string
          status: string
          suspended_reason: string | null
          tax_id: string | null
          timezone: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          base_currency?: string
          city?: string | null
          country_code?: string
          created_at?: string
          created_by?: string | null
          email?: string | null
          id?: string
          legal_name?: string | null
          license_number?: string | null
          name: string
          phone?: string | null
          secondary_currency?: string | null
          settings?: NonNullable<Json>
          slug: string
          status?: string
          suspended_reason?: string | null
          tax_id?: string | null
          timezone?: string
          updated_at?: string
        }
        Update: {
          address?: string | null
          base_currency?: string
          city?: string | null
          country_code?: string
          created_at?: string
          created_by?: string | null
          email?: string | null
          id?: string
          legal_name?: string | null
          license_number?: string | null
          name?: string
          phone?: string | null
          secondary_currency?: string | null
          settings?: NonNullable<Json>
          slug?: string
          status?: string
          suspended_reason?: string | null
          tax_id?: string | null
          timezone?: string
          updated_at?: string
        }
        Relationships: []
      }
      platform_admins: {
        Row: {
          created_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          user_id?: string
        }
        Relationships: []
      }
      platform_settings: {
        Row: {
          key: string
          updated_at: string
          updated_by: string | null
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          key: string
          updated_at?: string
          updated_by?: string | null
          value: NonNullable<Json>
        }
        Update: {
          key?: string
          updated_at?: string
          updated_by?: string | null
          value?: NonNullable<Json>
        }
        Relationships: []
      }
      product_batches: {
        Row: {
          batch_number: string
          branch_id: string
          created_at: string
          expires_on: string
          id: string
          manufactured_on: string | null
          pharmacy_id: string
          product_id: string
          quantity_received: number
          quantity_remaining: number
          received_at: string
          status: string
          supplier_id: string | null
          unit_cost: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          batch_number: string
          branch_id: string
          created_at?: string
          expires_on: string
          id?: string
          manufactured_on?: string | null
          pharmacy_id: string
          product_id: string
          quantity_received?: number
          quantity_remaining?: number
          received_at?: string
          status?: string
          supplier_id?: string | null
          unit_cost?: number
          updated_at?: string
        }
        Update: {
          batch_number?: string
          branch_id?: string
          created_at?: string
          expires_on?: string
          id?: string
          manufactured_on?: string | null
          pharmacy_id?: string
          product_id?: string
          quantity_received?: number
          quantity_remaining?: number
          received_at?: string
          status?: string
          supplier_id?: string | null
          unit_cost?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_batches_branch_id_pharmacy_id_fkey"
            columns: ["branch_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "pharmacy_id"]
          },
          {
            foreignKeyName: "product_batches_product_id_pharmacy_id_fkey"
            columns: ["product_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id", "pharmacy_id"]
          },
          {
            foreignKeyName: "product_batches_supplier_id_pharmacy_id_fkey"
            columns: ["supplier_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id", "pharmacy_id"]
          },
        ]
      }
      product_costs: {
        Row: {
          pharmacy_id: string
          product_id: string
          purchase_price: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          pharmacy_id: string
          product_id: string
          purchase_price?: number
          updated_at?: string
        }
        Update: {
          pharmacy_id?: string
          product_id?: string
          purchase_price?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_costs_product_id_pharmacy_id_fkey"
            columns: ["product_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id", "pharmacy_id"]
          },
        ]
      }
      product_units: {
        Row: {
          barcode: string | null
          created_at: string
          factor: number
          id: string
          is_default_sale: boolean
          name: string
          pharmacy_id: string
          product_id: string
          sale_price: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          barcode?: string | null
          created_at?: string
          factor: number
          id?: string
          is_default_sale?: boolean
          name: string
          pharmacy_id: string
          product_id: string
          sale_price?: number | null
          updated_at?: string
        }
        Update: {
          barcode?: string | null
          created_at?: string
          factor?: number
          id?: string
          is_default_sale?: boolean
          name?: string
          pharmacy_id?: string
          product_id?: string
          sale_price?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_units_product_id_pharmacy_id_fkey"
            columns: ["product_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id", "pharmacy_id"]
          },
        ]
      }
      products: {
        Row: {
          barcode: string | null
          base_unit: string
          category_id: string | null
          code: string | null
          created_at: string
          created_by: string | null
          description: string | null
          dosage: string | null
          dosage_form: string | null
          generic_name: string | null
          id: string
          manufacturer_id: string | null
          min_stock: number
          name: string
          packaging: string | null
          pharmacy_id: string
          requires_prescription: boolean
          sale_price: number
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          barcode?: string | null
          base_unit?: string
          category_id?: string | null
          code?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          dosage?: string | null
          dosage_form?: string | null
          generic_name?: string | null
          id?: string
          manufacturer_id?: string | null
          min_stock?: number
          name: string
          packaging?: string | null
          pharmacy_id: string
          requires_prescription?: boolean
          sale_price?: number
          status?: string
          updated_at?: string
        }
        Update: {
          barcode?: string | null
          base_unit?: string
          category_id?: string | null
          code?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          dosage?: string | null
          dosage_form?: string | null
          generic_name?: string | null
          id?: string
          manufacturer_id?: string | null
          min_stock?: number
          name?: string
          packaging?: string | null
          pharmacy_id?: string
          requires_prescription?: boolean
          sale_price?: number
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "products_category_id_pharmacy_id_fkey"
            columns: ["category_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id", "pharmacy_id"]
          },
          {
            foreignKeyName: "products_manufacturer_id_pharmacy_id_fkey"
            columns: ["manufacturer_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "manufacturers"
            referencedColumns: ["id", "pharmacy_id"]
          },
          {
            foreignKeyName: "products_pharmacy_id_fkey"
            columns: ["pharmacy_id"]
            isOneToOne: false
            referencedRelation: "pharmacies"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          full_name: string | null
          id: string
          phone: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          full_name?: string | null
          id: string
          phone?: string | null
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          full_name?: string | null
          id?: string
          phone?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      purchase_items: {
        Row: {
          id: string
          pharmacy_id: string
          product_id: string
          purchase_order_id: string
          quantity_ordered: number
          quantity_received: number
          unit_cost: number
        }
        ComputedFields: never
        Insert: {
          id?: string
          pharmacy_id: string
          product_id: string
          purchase_order_id: string
          quantity_ordered: number
          quantity_received?: number
          unit_cost: number
        }
        Update: {
          id?: string
          pharmacy_id?: string
          product_id?: string
          purchase_order_id?: string
          quantity_ordered?: number
          quantity_received?: number
          unit_cost?: number
        }
        Relationships: [
          {
            foreignKeyName: "purchase_items_product_id_pharmacy_id_fkey"
            columns: ["product_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id", "pharmacy_id"]
          },
          {
            foreignKeyName: "purchase_items_purchase_order_id_pharmacy_id_fkey"
            columns: ["purchase_order_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id", "pharmacy_id"]
          },
        ]
      }
      purchase_orders: {
        Row: {
          branch_id: string
          created_at: string
          created_by: string | null
          currency: string
          expected_date: string | null
          id: string
          notes: string | null
          number: string
          order_date: string
          pharmacy_id: string
          status: string
          supplier_id: string
          total_amount: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          created_at?: string
          created_by?: string | null
          currency?: string
          expected_date?: string | null
          id?: string
          notes?: string | null
          number: string
          order_date?: string
          pharmacy_id: string
          status?: string
          supplier_id: string
          total_amount?: number
          updated_at?: string
        }
        Update: {
          branch_id?: string
          created_at?: string
          created_by?: string | null
          currency?: string
          expected_date?: string | null
          id?: string
          notes?: string | null
          number?: string
          order_date?: string
          pharmacy_id?: string
          status?: string
          supplier_id?: string
          total_amount?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchase_orders_branch_id_pharmacy_id_fkey"
            columns: ["branch_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "pharmacy_id"]
          },
          {
            foreignKeyName: "purchase_orders_pharmacy_id_fkey"
            columns: ["pharmacy_id"]
            isOneToOne: false
            referencedRelation: "pharmacies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_orders_supplier_id_pharmacy_id_fkey"
            columns: ["supplier_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id", "pharmacy_id"]
          },
        ]
      }
      purchase_receipt_items: {
        Row: {
          batch_id: string
          id: string
          pharmacy_id: string
          purchase_item_id: string
          quantity: number
          receipt_id: string
          unit_cost: number
        }
        ComputedFields: never
        Insert: {
          batch_id: string
          id?: string
          pharmacy_id: string
          purchase_item_id: string
          quantity: number
          receipt_id: string
          unit_cost: number
        }
        Update: {
          batch_id?: string
          id?: string
          pharmacy_id?: string
          purchase_item_id?: string
          quantity?: number
          receipt_id?: string
          unit_cost?: number
        }
        Relationships: [
          {
            foreignKeyName: "purchase_receipt_items_batch_id_pharmacy_id_fkey"
            columns: ["batch_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "product_batches"
            referencedColumns: ["id", "pharmacy_id"]
          },
          {
            foreignKeyName: "purchase_receipt_items_purchase_item_id_pharmacy_id_fkey"
            columns: ["purchase_item_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "purchase_items"
            referencedColumns: ["id", "pharmacy_id"]
          },
          {
            foreignKeyName: "purchase_receipt_items_receipt_id_pharmacy_id_fkey"
            columns: ["receipt_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "purchase_receipts"
            referencedColumns: ["id", "pharmacy_id"]
          },
        ]
      }
      purchase_receipts: {
        Row: {
          id: string
          notes: string | null
          number: string
          pharmacy_id: string
          purchase_order_id: string
          received_at: string
          received_by: string | null
        }
        ComputedFields: never
        Insert: {
          id?: string
          notes?: string | null
          number: string
          pharmacy_id: string
          purchase_order_id: string
          received_at?: string
          received_by?: string | null
        }
        Update: {
          id?: string
          notes?: string | null
          number?: string
          pharmacy_id?: string
          purchase_order_id?: string
          received_at?: string
          received_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "purchase_receipts_purchase_order_id_pharmacy_id_fkey"
            columns: ["purchase_order_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id", "pharmacy_id"]
          },
        ]
      }
      role_permissions: {
        Row: {
          permission_code: string
          role_id: string
        }
        ComputedFields: never
        Insert: {
          permission_code: string
          role_id: string
        }
        Update: {
          permission_code?: string
          role_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "role_permissions_permission_code_fkey"
            columns: ["permission_code"]
            isOneToOne: false
            referencedRelation: "permissions"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "role_permissions_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
        ]
      }
      roles: {
        Row: {
          code: string
          created_at: string
          description: string | null
          id: string
          is_system: boolean
          name: string
          pharmacy_id: string | null
          rank: number
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          description?: string | null
          id?: string
          is_system?: boolean
          name: string
          pharmacy_id?: string | null
          rank?: number
        }
        Update: {
          code?: string
          created_at?: string
          description?: string | null
          id?: string
          is_system?: boolean
          name?: string
          pharmacy_id?: string | null
          rank?: number
        }
        Relationships: [
          {
            foreignKeyName: "roles_pharmacy_id_fkey"
            columns: ["pharmacy_id"]
            isOneToOne: false
            referencedRelation: "pharmacies"
            referencedColumns: ["id"]
          },
        ]
      }
      sale_item_batches: {
        Row: {
          base_quantity: number
          batch_id: string
          id: string
          pharmacy_id: string
          returned_base_quantity: number
          sale_item_id: string
          unit_cost: number
        }
        ComputedFields: never
        Insert: {
          base_quantity: number
          batch_id: string
          id?: string
          pharmacy_id: string
          returned_base_quantity?: number
          sale_item_id: string
          unit_cost: number
        }
        Update: {
          base_quantity?: number
          batch_id?: string
          id?: string
          pharmacy_id?: string
          returned_base_quantity?: number
          sale_item_id?: string
          unit_cost?: number
        }
        Relationships: [
          {
            foreignKeyName: "sale_item_batches_batch_id_pharmacy_id_fkey"
            columns: ["batch_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "product_batches"
            referencedColumns: ["id", "pharmacy_id"]
          },
          {
            foreignKeyName: "sale_item_batches_sale_item_id_pharmacy_id_fkey"
            columns: ["sale_item_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "sale_items"
            referencedColumns: ["id", "pharmacy_id"]
          },
        ]
      }
      sale_items: {
        Row: {
          base_quantity: number
          discount_amount: number
          id: string
          line_total: number
          pharmacy_id: string
          product_id: string
          quantity: number
          returned_base_quantity: number
          sale_id: string
          unit_factor: number
          unit_id: string | null
          unit_name: string
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          base_quantity: number
          discount_amount?: number
          id?: string
          line_total: number
          pharmacy_id: string
          product_id: string
          quantity: number
          returned_base_quantity?: number
          sale_id: string
          unit_factor: number
          unit_id?: string | null
          unit_name: string
          unit_price: number
        }
        Update: {
          base_quantity?: number
          discount_amount?: number
          id?: string
          line_total?: number
          pharmacy_id?: string
          product_id?: string
          quantity?: number
          returned_base_quantity?: number
          sale_id?: string
          unit_factor?: number
          unit_id?: string | null
          unit_name?: string
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "sale_items_product_id_pharmacy_id_fkey"
            columns: ["product_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id", "pharmacy_id"]
          },
          {
            foreignKeyName: "sale_items_sale_id_pharmacy_id_fkey"
            columns: ["sale_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["id", "pharmacy_id"]
          },
          {
            foreignKeyName: "sale_items_unit_id_pharmacy_id_fkey"
            columns: ["unit_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "product_units"
            referencedColumns: ["id", "pharmacy_id"]
          },
        ]
      }
      sale_return_items: {
        Row: {
          amount: number
          base_quantity: number
          batch_id: string
          id: string
          pharmacy_id: string
          restocked: boolean
          return_id: string
          sale_item_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          base_quantity: number
          batch_id: string
          id?: string
          pharmacy_id: string
          restocked?: boolean
          return_id: string
          sale_item_id: string
        }
        Update: {
          amount?: number
          base_quantity?: number
          batch_id?: string
          id?: string
          pharmacy_id?: string
          restocked?: boolean
          return_id?: string
          sale_item_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sale_return_items_batch_id_pharmacy_id_fkey"
            columns: ["batch_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "product_batches"
            referencedColumns: ["id", "pharmacy_id"]
          },
          {
            foreignKeyName: "sale_return_items_return_id_pharmacy_id_fkey"
            columns: ["return_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "sale_returns"
            referencedColumns: ["id", "pharmacy_id"]
          },
          {
            foreignKeyName: "sale_return_items_sale_item_id_pharmacy_id_fkey"
            columns: ["sale_item_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "sale_items"
            referencedColumns: ["id", "pharmacy_id"]
          },
        ]
      }
      sale_returns: {
        Row: {
          client_request_id: string
          created_at: string
          created_by: string
          id: string
          number: string
          pharmacy_id: string
          reason: string
          sale_id: string
          total: number
        }
        ComputedFields: never
        Insert: {
          client_request_id: string
          created_at?: string
          created_by: string
          id?: string
          number: string
          pharmacy_id: string
          reason: string
          sale_id: string
          total: number
        }
        Update: {
          client_request_id?: string
          created_at?: string
          created_by?: string
          id?: string
          number?: string
          pharmacy_id?: string
          reason?: string
          sale_id?: string
          total?: number
        }
        Relationships: [
          {
            foreignKeyName: "sale_returns_sale_id_pharmacy_id_fkey"
            columns: ["sale_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["id", "pharmacy_id"]
          },
        ]
      }
      sales: {
        Row: {
          amount_paid: number
          branch_id: string
          cash_session_id: string | null
          change_given: number
          client_request_id: string
          currency: string
          customer_id: string | null
          discount_total: number
          id: string
          notes: string | null
          number: string
          pharmacy_id: string
          sold_at: string
          sold_by: string
          status: string
          subtotal: number
          total: number
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        ComputedFields: never
        Insert: {
          amount_paid?: number
          branch_id: string
          cash_session_id?: string | null
          change_given?: number
          client_request_id: string
          currency: string
          customer_id?: string | null
          discount_total?: number
          id?: string
          notes?: string | null
          number: string
          pharmacy_id: string
          sold_at?: string
          sold_by: string
          status?: string
          subtotal: number
          total: number
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          amount_paid?: number
          branch_id?: string
          cash_session_id?: string | null
          change_given?: number
          client_request_id?: string
          currency?: string
          customer_id?: string | null
          discount_total?: number
          id?: string
          notes?: string | null
          number?: string
          pharmacy_id?: string
          sold_at?: string
          sold_by?: string
          status?: string
          subtotal?: number
          total?: number
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sales_branch_id_pharmacy_id_fkey"
            columns: ["branch_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "pharmacy_id"]
          },
          {
            foreignKeyName: "sales_cash_session_id_pharmacy_id_fkey"
            columns: ["cash_session_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "cash_sessions"
            referencedColumns: ["id", "pharmacy_id"]
          },
          {
            foreignKeyName: "sales_customer_id_pharmacy_id_fkey"
            columns: ["customer_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id", "pharmacy_id"]
          },
        ]
      }
      stock_movements: {
        Row: {
          balance_after: number
          batch_id: string
          branch_id: string
          created_at: string
          created_by: string | null
          id: number
          movement_type: string
          pharmacy_id: string
          product_id: string
          quantity: number
          reason: string | null
          reference_id: string | null
          reference_type: string | null
          unit_cost: number
        }
        ComputedFields: never
        Insert: {
          balance_after: number
          batch_id: string
          branch_id: string
          created_at?: string
          created_by?: string | null
          id?: never
          movement_type: string
          pharmacy_id: string
          product_id: string
          quantity: number
          reason?: string | null
          reference_id?: string | null
          reference_type?: string | null
          unit_cost?: number
        }
        Update: {
          balance_after?: number
          batch_id?: string
          branch_id?: string
          created_at?: string
          created_by?: string | null
          id?: never
          movement_type?: string
          pharmacy_id?: string
          product_id?: string
          quantity?: number
          reason?: string | null
          reference_id?: string | null
          reference_type?: string | null
          unit_cost?: number
        }
        Relationships: [
          {
            foreignKeyName: "stock_movements_batch_id_pharmacy_id_fkey"
            columns: ["batch_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "product_batches"
            referencedColumns: ["id", "pharmacy_id"]
          },
          {
            foreignKeyName: "stock_movements_branch_id_pharmacy_id_fkey"
            columns: ["branch_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "pharmacy_id"]
          },
          {
            foreignKeyName: "stock_movements_product_id_pharmacy_id_fkey"
            columns: ["product_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id", "pharmacy_id"]
          },
        ]
      }
      stock_transfer_items: {
        Row: {
          id: string
          pharmacy_id: string
          product_id: string
          quantity: number
          received_quantity: number | null
          source_batch_id: string
          transfer_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          pharmacy_id: string
          product_id: string
          quantity: number
          received_quantity?: number | null
          source_batch_id: string
          transfer_id: string
        }
        Update: {
          id?: string
          pharmacy_id?: string
          product_id?: string
          quantity?: number
          received_quantity?: number | null
          source_batch_id?: string
          transfer_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_transfer_items_product_id_pharmacy_id_fkey"
            columns: ["product_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id", "pharmacy_id"]
          },
          {
            foreignKeyName: "stock_transfer_items_source_batch_id_pharmacy_id_fkey"
            columns: ["source_batch_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "product_batches"
            referencedColumns: ["id", "pharmacy_id"]
          },
          {
            foreignKeyName: "stock_transfer_items_transfer_id_pharmacy_id_fkey"
            columns: ["transfer_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "stock_transfers"
            referencedColumns: ["id", "pharmacy_id"]
          },
        ]
      }
      stock_transfers: {
        Row: {
          created_at: string
          created_by: string | null
          from_branch_id: string
          id: string
          notes: string | null
          number: string
          pharmacy_id: string
          received_at: string | null
          received_by: string | null
          sent_at: string | null
          sent_by: string | null
          status: string
          to_branch_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          from_branch_id: string
          id?: string
          notes?: string | null
          number: string
          pharmacy_id: string
          received_at?: string | null
          received_by?: string | null
          sent_at?: string | null
          sent_by?: string | null
          status?: string
          to_branch_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          from_branch_id?: string
          id?: string
          notes?: string | null
          number?: string
          pharmacy_id?: string
          received_at?: string | null
          received_by?: string | null
          sent_at?: string | null
          sent_by?: string | null
          status?: string
          to_branch_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_transfers_from_branch_id_pharmacy_id_fkey"
            columns: ["from_branch_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "pharmacy_id"]
          },
          {
            foreignKeyName: "stock_transfers_pharmacy_id_fkey"
            columns: ["pharmacy_id"]
            isOneToOne: false
            referencedRelation: "pharmacies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_transfers_to_branch_id_pharmacy_id_fkey"
            columns: ["to_branch_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "pharmacy_id"]
          },
        ]
      }
      subscription_payments: {
        Row: {
          amount: number
          billing_cycle: string
          created_at: string
          currency: string
          id: string
          paid_at: string | null
          period_end: string | null
          period_start: string | null
          pharmacy_id: string
          plan_id: string
          provider: string
          provider_reference: string | null
          status: string
          subscription_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          billing_cycle: string
          created_at?: string
          currency: string
          id?: string
          paid_at?: string | null
          period_end?: string | null
          period_start?: string | null
          pharmacy_id: string
          plan_id: string
          provider: string
          provider_reference?: string | null
          status?: string
          subscription_id: string
          updated_at?: string
        }
        Update: {
          amount?: number
          billing_cycle?: string
          created_at?: string
          currency?: string
          id?: string
          paid_at?: string | null
          period_end?: string | null
          period_start?: string | null
          pharmacy_id?: string
          plan_id?: string
          provider?: string
          provider_reference?: string | null
          status?: string
          subscription_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "subscription_payments_pharmacy_id_fkey"
            columns: ["pharmacy_id"]
            isOneToOne: false
            referencedRelation: "pharmacies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscription_payments_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "subscription_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscription_payments_subscription_id_fkey"
            columns: ["subscription_id"]
            isOneToOne: false
            referencedRelation: "subscriptions"
            referencedColumns: ["id"]
          },
        ]
      }
      subscription_plans: {
        Row: {
          code: string
          created_at: string
          currency: string
          description: string | null
          features: NonNullable<Json>
          id: string
          is_active: boolean
          max_branches: number | null
          max_products: number | null
          max_users: number | null
          name: string
          price_monthly: number
          price_yearly: number
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          currency?: string
          description?: string | null
          features?: NonNullable<Json>
          id?: string
          is_active?: boolean
          max_branches?: number | null
          max_products?: number | null
          max_users?: number | null
          name: string
          price_monthly: number
          price_yearly: number
          sort_order?: number
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          currency?: string
          description?: string | null
          features?: NonNullable<Json>
          id?: string
          is_active?: boolean
          max_branches?: number | null
          max_products?: number | null
          max_users?: number | null
          name?: string
          price_monthly?: number
          price_yearly?: number
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      subscriptions: {
        Row: {
          billing_cycle: string
          cancel_at_period_end: boolean
          created_at: string
          current_period_end: string | null
          current_period_start: string | null
          id: string
          pharmacy_id: string
          plan_id: string
          status: string
          trial_ends_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          billing_cycle?: string
          cancel_at_period_end?: boolean
          created_at?: string
          current_period_end?: string | null
          current_period_start?: string | null
          id?: string
          pharmacy_id: string
          plan_id: string
          status: string
          trial_ends_at?: string | null
          updated_at?: string
        }
        Update: {
          billing_cycle?: string
          cancel_at_period_end?: boolean
          created_at?: string
          current_period_end?: string | null
          current_period_start?: string | null
          id?: string
          pharmacy_id?: string
          plan_id?: string
          status?: string
          trial_ends_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "subscriptions_pharmacy_id_fkey"
            columns: ["pharmacy_id"]
            isOneToOne: true
            referencedRelation: "pharmacies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscriptions_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "subscription_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      supplier_invoices: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          currency: string
          due_date: string | null
          id: string
          invoice_date: string
          invoice_number: string
          pharmacy_id: string
          purchase_order_id: string | null
          status: string
          supplier_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          currency?: string
          due_date?: string | null
          id?: string
          invoice_date: string
          invoice_number: string
          pharmacy_id: string
          purchase_order_id?: string | null
          status?: string
          supplier_id: string
          updated_at?: string
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          currency?: string
          due_date?: string | null
          id?: string
          invoice_date?: string
          invoice_number?: string
          pharmacy_id?: string
          purchase_order_id?: string | null
          status?: string
          supplier_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "supplier_invoices_pharmacy_id_fkey"
            columns: ["pharmacy_id"]
            isOneToOne: false
            referencedRelation: "pharmacies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_invoices_purchase_order_id_pharmacy_id_fkey"
            columns: ["purchase_order_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id", "pharmacy_id"]
          },
          {
            foreignKeyName: "supplier_invoices_supplier_id_pharmacy_id_fkey"
            columns: ["supplier_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id", "pharmacy_id"]
          },
        ]
      }
      supplier_payments: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          currency: string
          id: string
          invoice_id: string | null
          method: string
          paid_at: string
          pharmacy_id: string
          reference: string | null
          supplier_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          currency?: string
          id?: string
          invoice_id?: string | null
          method: string
          paid_at?: string
          pharmacy_id: string
          reference?: string | null
          supplier_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          currency?: string
          id?: string
          invoice_id?: string | null
          method?: string
          paid_at?: string
          pharmacy_id?: string
          reference?: string | null
          supplier_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "supplier_payments_invoice_id_pharmacy_id_fkey"
            columns: ["invoice_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "supplier_invoices"
            referencedColumns: ["id", "pharmacy_id"]
          },
          {
            foreignKeyName: "supplier_payments_pharmacy_id_fkey"
            columns: ["pharmacy_id"]
            isOneToOne: false
            referencedRelation: "pharmacies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_payments_supplier_id_pharmacy_id_fkey"
            columns: ["supplier_id", "pharmacy_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id", "pharmacy_id"]
          },
        ]
      }
      suppliers: {
        Row: {
          address: string | null
          contact_name: string | null
          created_at: string
          email: string | null
          id: string
          name: string
          notes: string | null
          pharmacy_id: string
          phone: string | null
          status: string
          tax_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          contact_name?: string | null
          created_at?: string
          email?: string | null
          id?: string
          name: string
          notes?: string | null
          pharmacy_id: string
          phone?: string | null
          status?: string
          tax_id?: string | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          contact_name?: string | null
          created_at?: string
          email?: string | null
          id?: string
          name?: string
          notes?: string | null
          pharmacy_id?: string
          phone?: string | null
          status?: string
          tax_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "suppliers_pharmacy_id_fkey"
            columns: ["pharmacy_id"]
            isOneToOne: false
            referencedRelation: "pharmacies"
            referencedColumns: ["id"]
          },
        ]
      }
      support_access_grants: {
        Row: {
          admin_user_id: string
          created_at: string
          expires_at: string
          granted_by: string
          id: string
          pharmacy_id: string
          reason: string
          revoked_at: string | null
        }
        ComputedFields: never
        Insert: {
          admin_user_id: string
          created_at?: string
          expires_at: string
          granted_by: string
          id?: string
          pharmacy_id: string
          reason: string
          revoked_at?: string | null
        }
        Update: {
          admin_user_id?: string
          created_at?: string
          expires_at?: string
          granted_by?: string
          id?: string
          pharmacy_id?: string
          reason?: string
          revoked_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "support_access_grants_pharmacy_id_fkey"
            columns: ["pharmacy_id"]
            isOneToOne: false
            referencedRelation: "pharmacies"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      [_ in never]: never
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
