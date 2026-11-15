export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      bank_accounts: {
        Row: {
          account_type: string;
          corporation_id: string;
          created_at: string;
          created_by: string | null;
          currency: string;
          id: string;
          institution: string | null;
          last_four: string | null;
          name: string;
          status: string;
          updated_at: string;
          updated_by: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          account_type: string;
          corporation_id: string;
          created_at?: string;
          created_by?: string | null;
          currency?: string;
          id?: string;
          institution?: string | null;
          last_four?: string | null;
          name: string;
          status?: string;
          updated_at?: string;
          updated_by?: string | null;
          workspace_id: string;
        };
        Update: {
          account_type?: string;
          corporation_id?: string;
          created_at?: string;
          created_by?: string | null;
          currency?: string;
          id?: string;
          institution?: string | null;
          last_four?: string | null;
          name?: string;
          status?: string;
          updated_at?: string;
          updated_by?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'bank_accounts_workspace_id_corporation_id_fkey';
            columns: ['workspace_id', 'corporation_id'];
            isOneToOne: false;
            referencedRelation: 'corporations';
            referencedColumns: ['workspace_id', 'id'];
          },
        ];
      };
      client_contacts: {
        Row: {
          client_id: string;
          corporation_id: string;
          created_at: string;
          created_by: string | null;
          email: string | null;
          id: string;
          is_primary: boolean;
          name: string;
          phone: string | null;
          position: string | null;
          updated_at: string;
          updated_by: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          client_id: string;
          corporation_id: string;
          created_at?: string;
          created_by?: string | null;
          email?: string | null;
          id?: string;
          is_primary?: boolean;
          name: string;
          phone?: string | null;
          position?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          workspace_id: string;
        };
        Update: {
          client_id?: string;
          corporation_id?: string;
          created_at?: string;
          created_by?: string | null;
          email?: string | null;
          id?: string;
          is_primary?: boolean;
          name?: string;
          phone?: string | null;
          position?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'client_contacts_corporation_id_client_id_fkey';
            columns: ['corporation_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'client_contacts_workspace_id_corporation_id_fkey';
            columns: ['workspace_id', 'corporation_id'];
            isOneToOne: false;
            referencedRelation: 'corporations';
            referencedColumns: ['workspace_id', 'id'];
          },
        ];
      };
      client_documents: {
        Row: {
          client_id: string;
          corporation_id: string;
          created_at: string;
          created_by: string | null;
          document_id: string;
          id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          client_id: string;
          corporation_id: string;
          created_at?: string;
          created_by?: string | null;
          document_id: string;
          id?: string;
          workspace_id: string;
        };
        Update: {
          client_id?: string;
          corporation_id?: string;
          created_at?: string;
          created_by?: string | null;
          document_id?: string;
          id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'client_documents_corporation_id_client_id_fkey';
            columns: ['corporation_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'client_documents_corporation_id_document_id_fkey';
            columns: ['corporation_id', 'document_id'];
            isOneToOne: false;
            referencedRelation: 'documents';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'client_documents_workspace_id_corporation_id_fkey';
            columns: ['workspace_id', 'corporation_id'];
            isOneToOne: false;
            referencedRelation: 'corporations';
            referencedColumns: ['workspace_id', 'id'];
          },
        ];
      };
      clients: {
        Row: {
          billing_address_line1: string | null;
          billing_address_line2: string | null;
          billing_city: string | null;
          billing_country: string;
          billing_postal_code: string | null;
          billing_region: string | null;
          company_name: string | null;
          corporation_id: string;
          created_at: string;
          created_by: string | null;
          currency: string;
          email: string | null;
          id: string;
          is_non_resident: boolean;
          name: string;
          notes: string | null;
          payment_terms_days: number;
          phone: string | null;
          province_for_tax: string | null;
          status: string;
          tax_identifier: string | null;
          updated_at: string;
          updated_by: string | null;
          website: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          billing_address_line1?: string | null;
          billing_address_line2?: string | null;
          billing_city?: string | null;
          billing_country?: string;
          billing_postal_code?: string | null;
          billing_region?: string | null;
          company_name?: string | null;
          corporation_id: string;
          created_at?: string;
          created_by?: string | null;
          currency?: string;
          email?: string | null;
          id?: string;
          is_non_resident?: boolean;
          name: string;
          notes?: string | null;
          payment_terms_days?: number;
          phone?: string | null;
          province_for_tax?: string | null;
          status?: string;
          tax_identifier?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          website?: string | null;
          workspace_id: string;
        };
        Update: {
          billing_address_line1?: string | null;
          billing_address_line2?: string | null;
          billing_city?: string | null;
          billing_country?: string;
          billing_postal_code?: string | null;
          billing_region?: string | null;
          company_name?: string | null;
          corporation_id?: string;
          created_at?: string;
          created_by?: string | null;
          currency?: string;
          email?: string | null;
          id?: string;
          is_non_resident?: boolean;
          name?: string;
          notes?: string | null;
          payment_terms_days?: number;
          phone?: string | null;
          province_for_tax?: string | null;
          status?: string;
          tax_identifier?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          website?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'clients_workspace_id_corporation_id_fkey';
            columns: ['workspace_id', 'corporation_id'];
            isOneToOne: false;
            referencedRelation: 'corporations';
            referencedColumns: ['workspace_id', 'id'];
          },
        ];
      };
      contract_documents: {
        Row: {
          contract_id: string;
          corporation_id: string;
          created_at: string;
          created_by: string | null;
          document_id: string;
          id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          contract_id: string;
          corporation_id: string;
          created_at?: string;
          created_by?: string | null;
          document_id: string;
          id?: string;
          workspace_id: string;
        };
        Update: {
          contract_id?: string;
          corporation_id?: string;
          created_at?: string;
          created_by?: string | null;
          document_id?: string;
          id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'contract_documents_corporation_id_contract_id_fkey';
            columns: ['corporation_id', 'contract_id'];
            isOneToOne: false;
            referencedRelation: 'contracts';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'contract_documents_corporation_id_document_id_fkey';
            columns: ['corporation_id', 'document_id'];
            isOneToOne: false;
            referencedRelation: 'documents';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'contract_documents_workspace_id_corporation_id_fkey';
            columns: ['workspace_id', 'corporation_id'];
            isOneToOne: false;
            referencedRelation: 'corporations';
            referencedColumns: ['workspace_id', 'id'];
          },
        ];
      };
      contracts: {
        Row: {
          billing_frequency: string | null;
          billing_model: string;
          client_id: string;
          contract_number: string;
          contract_type: string;
          corporation_id: string;
          created_at: string;
          created_by: string | null;
          currency: string;
          daily_rate: number | null;
          description: string | null;
          end_date: string | null;
          expected_hours: number | null;
          fixed_amount: number | null;
          hourly_rate: number | null;
          id: string;
          monthly_retainer: number | null;
          payment_terms_days: number | null;
          recurring_cadence: string | null;
          recurring_interval_days: number | null;
          recurring_next_date: string | null;
          renewal_reminder_days: number | null;
          start_date: string | null;
          status: string;
          title: string;
          updated_at: string;
          updated_by: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          billing_frequency?: string | null;
          billing_model: string;
          client_id: string;
          contract_number: string;
          contract_type: string;
          corporation_id: string;
          created_at?: string;
          created_by?: string | null;
          currency?: string;
          daily_rate?: number | null;
          description?: string | null;
          end_date?: string | null;
          expected_hours?: number | null;
          fixed_amount?: number | null;
          hourly_rate?: number | null;
          id?: string;
          monthly_retainer?: number | null;
          payment_terms_days?: number | null;
          recurring_cadence?: string | null;
          recurring_interval_days?: number | null;
          recurring_next_date?: string | null;
          renewal_reminder_days?: number | null;
          start_date?: string | null;
          status?: string;
          title: string;
          updated_at?: string;
          updated_by?: string | null;
          workspace_id: string;
        };
        Update: {
          billing_frequency?: string | null;
          billing_model?: string;
          client_id?: string;
          contract_number?: string;
          contract_type?: string;
          corporation_id?: string;
          created_at?: string;
          created_by?: string | null;
          currency?: string;
          daily_rate?: number | null;
          description?: string | null;
          end_date?: string | null;
          expected_hours?: number | null;
          fixed_amount?: number | null;
          hourly_rate?: number | null;
          id?: string;
          monthly_retainer?: number | null;
          payment_terms_days?: number | null;
          recurring_cadence?: string | null;
          recurring_interval_days?: number | null;
          recurring_next_date?: string | null;
          renewal_reminder_days?: number | null;
          start_date?: string | null;
          status?: string;
          title?: string;
          updated_at?: string;
          updated_by?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'contracts_corporation_id_client_id_fkey';
            columns: ['corporation_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'contracts_workspace_id_corporation_id_fkey';
            columns: ['workspace_id', 'corporation_id'];
            isOneToOne: false;
            referencedRelation: 'corporations';
            referencedColumns: ['workspace_id', 'id'];
          },
        ];
      };
      corporation_gst_methods: {
        Row: {
          corporation_id: string;
          created_at: string;
          created_by: string | null;
          effective_from: string;
          effective_to: string | null;
          id: string;
          method: string;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          corporation_id: string;
          created_at?: string;
          created_by?: string | null;
          effective_from: string;
          effective_to?: string | null;
          id?: string;
          method: string;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          corporation_id?: string;
          created_at?: string;
          created_by?: string | null;
          effective_from?: string;
          effective_to?: string | null;
          id?: string;
          method?: string;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'corporation_gst_methods_workspace_id_corporation_id_fkey';
            columns: ['workspace_id', 'corporation_id'];
            isOneToOne: false;
            referencedRelation: 'corporations';
            referencedColumns: ['workspace_id', 'id'];
          },
        ];
      };
      corporation_gst_registrations: {
        Row: {
          corporation_id: string;
          created_at: string;
          created_by: string | null;
          effective_from: string;
          effective_to: string | null;
          filing_frequency: string | null;
          gst_hst_number: string | null;
          id: string;
          registered: boolean;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          corporation_id: string;
          created_at?: string;
          created_by?: string | null;
          effective_from: string;
          effective_to?: string | null;
          filing_frequency?: string | null;
          gst_hst_number?: string | null;
          id?: string;
          registered: boolean;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          corporation_id?: string;
          created_at?: string;
          created_by?: string | null;
          effective_from?: string;
          effective_to?: string | null;
          filing_frequency?: string | null;
          gst_hst_number?: string | null;
          id?: string;
          registered?: boolean;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'corporation_gst_registrations_workspace_id_corporation_id_fkey';
            columns: ['workspace_id', 'corporation_id'];
            isOneToOne: false;
            referencedRelation: 'corporations';
            referencedColumns: ['workspace_id', 'id'];
          },
        ];
      };
      corporation_members: {
        Row: {
          corporation_id: string;
          created_at: string;
          id: string;
          role: Database['public']['Enums']['member_role'];
          user_id: string;
          workspace_id: string;
          workspace_member_id: string;
        };
        ComputedFields: never;
        Insert: {
          corporation_id: string;
          created_at?: string;
          id?: string;
          role: Database['public']['Enums']['member_role'];
          user_id: string;
          workspace_id: string;
          workspace_member_id: string;
        };
        Update: {
          corporation_id?: string;
          created_at?: string;
          id?: string;
          role?: Database['public']['Enums']['member_role'];
          user_id?: string;
          workspace_id?: string;
          workspace_member_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'corporation_members_workspace_id_corporation_id_fkey';
            columns: ['workspace_id', 'corporation_id'];
            isOneToOne: false;
            referencedRelation: 'corporations';
            referencedColumns: ['workspace_id', 'id'];
          },
          {
            foreignKeyName: 'corporation_members_workspace_member_id_workspace_id_user__fkey';
            columns: ['workspace_member_id', 'workspace_id', 'user_id', 'role'];
            isOneToOne: false;
            referencedRelation: 'workspace_members';
            referencedColumns: ['id', 'workspace_id', 'user_id', 'role'];
          },
        ];
      };
      corporation_payroll_settings: {
        Row: {
          corporation_id: string;
          created_at: string;
          created_by: string | null;
          effective_from: string;
          effective_to: string | null;
          id: string;
          payroll_account_status: string;
          remitter_type: string | null;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          corporation_id: string;
          created_at?: string;
          created_by?: string | null;
          effective_from: string;
          effective_to?: string | null;
          id?: string;
          payroll_account_status: string;
          remitter_type?: string | null;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          corporation_id?: string;
          created_at?: string;
          created_by?: string | null;
          effective_from?: string;
          effective_to?: string | null;
          id?: string;
          payroll_account_status?: string;
          remitter_type?: string | null;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'corporation_payroll_settings_workspace_id_corporation_id_fkey';
            columns: ['workspace_id', 'corporation_id'];
            isOneToOne: false;
            referencedRelation: 'corporations';
            referencedColumns: ['workspace_id', 'id'];
          },
        ];
      };
      corporations: {
        Row: {
          address_line1: string | null;
          address_line2: string | null;
          business_number: string | null;
          city: string | null;
          created_at: string;
          created_by: string | null;
          fiscal_year_end_day: number;
          fiscal_year_end_month: number;
          functional_currency: string;
          id: string;
          incorporation_date: string | null;
          industry: string | null;
          invoices_other_currencies: boolean;
          legal_name: string;
          onboarding_steps: NonNullable<Json>;
          operating_name: string | null;
          postal_code: string | null;
          province: string;
          reporting_preference: string;
          settings: NonNullable<Json>;
          status: string;
          timezone: string;
          updated_at: string;
          website: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          address_line1?: string | null;
          address_line2?: string | null;
          business_number?: string | null;
          city?: string | null;
          created_at?: string;
          created_by?: string | null;
          fiscal_year_end_day: number;
          fiscal_year_end_month: number;
          functional_currency?: string;
          id?: string;
          incorporation_date?: string | null;
          industry?: string | null;
          invoices_other_currencies?: boolean;
          legal_name: string;
          onboarding_steps?: NonNullable<Json>;
          operating_name?: string | null;
          postal_code?: string | null;
          province?: string;
          reporting_preference?: string;
          settings?: NonNullable<Json>;
          status?: string;
          timezone?: string;
          updated_at?: string;
          website?: string | null;
          workspace_id: string;
        };
        Update: {
          address_line1?: string | null;
          address_line2?: string | null;
          business_number?: string | null;
          city?: string | null;
          created_at?: string;
          created_by?: string | null;
          fiscal_year_end_day?: number;
          fiscal_year_end_month?: number;
          functional_currency?: string;
          id?: string;
          incorporation_date?: string | null;
          industry?: string | null;
          invoices_other_currencies?: boolean;
          legal_name?: string;
          onboarding_steps?: NonNullable<Json>;
          operating_name?: string | null;
          postal_code?: string | null;
          province?: string;
          reporting_preference?: string;
          settings?: NonNullable<Json>;
          status?: string;
          timezone?: string;
          updated_at?: string;
          website?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'corporations_workspace_id_fkey';
            columns: ['workspace_id'];
            isOneToOne: false;
            referencedRelation: 'workspaces';
            referencedColumns: ['id'];
          },
        ];
      };
      documents: {
        Row: {
          client_request_id: string | null;
          content_type: string;
          corporation_id: string;
          created_at: string;
          description: string | null;
          document_type: string;
          file_name: string;
          file_size: number;
          id: string;
          is_sensitive: boolean;
          sha256: string | null;
          status: string;
          storage_path: string;
          tags: string[];
          updated_at: string;
          uploaded_by: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          client_request_id?: string | null;
          content_type: string;
          corporation_id: string;
          created_at?: string;
          description?: string | null;
          document_type?: string;
          file_name: string;
          file_size: number;
          id?: string;
          is_sensitive?: boolean;
          sha256?: string | null;
          status?: string;
          storage_path: string;
          tags?: string[];
          updated_at?: string;
          uploaded_by?: string | null;
          workspace_id: string;
        };
        Update: {
          client_request_id?: string | null;
          content_type?: string;
          corporation_id?: string;
          created_at?: string;
          description?: string | null;
          document_type?: string;
          file_name?: string;
          file_size?: number;
          id?: string;
          is_sensitive?: boolean;
          sha256?: string | null;
          status?: string;
          storage_path?: string;
          tags?: string[];
          updated_at?: string;
          uploaded_by?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'documents_workspace_id_corporation_id_fkey';
            columns: ['workspace_id', 'corporation_id'];
            isOneToOne: false;
            referencedRelation: 'corporations';
            referencedColumns: ['workspace_id', 'id'];
          },
        ];
      };
      invitation_corporations: {
        Row: {
          corporation_id: string;
          invitation_id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          corporation_id: string;
          invitation_id: string;
          workspace_id: string;
        };
        Update: {
          corporation_id?: string;
          invitation_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'invitation_corporations_invitation_id_workspace_id_fkey';
            columns: ['invitation_id', 'workspace_id'];
            isOneToOne: false;
            referencedRelation: 'invitations';
            referencedColumns: ['id', 'workspace_id'];
          },
          {
            foreignKeyName: 'invitation_corporations_workspace_id_corporation_id_fkey';
            columns: ['workspace_id', 'corporation_id'];
            isOneToOne: false;
            referencedRelation: 'corporations';
            referencedColumns: ['workspace_id', 'id'];
          },
        ];
      };
      invitations: {
        Row: {
          accepted_at: string | null;
          accepted_by: string | null;
          corporation_scope: string;
          created_at: string;
          email: string;
          expires_at: string;
          id: string;
          invited_by: string | null;
          revoked_at: string | null;
          role: Database['public']['Enums']['member_role'];
          status: string;
          token_hash: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          accepted_at?: string | null;
          accepted_by?: string | null;
          corporation_scope: string;
          created_at?: string;
          email: string;
          expires_at: string;
          id?: string;
          invited_by?: string | null;
          revoked_at?: string | null;
          role: Database['public']['Enums']['member_role'];
          status?: string;
          token_hash: string;
          workspace_id: string;
        };
        Update: {
          accepted_at?: string | null;
          accepted_by?: string | null;
          corporation_scope?: string;
          created_at?: string;
          email?: string;
          expires_at?: string;
          id?: string;
          invited_by?: string | null;
          revoked_at?: string | null;
          role?: Database['public']['Enums']['member_role'];
          status?: string;
          token_hash?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'invitations_workspace_id_fkey';
            columns: ['workspace_id'];
            isOneToOne: false;
            referencedRelation: 'workspaces';
            referencedColumns: ['id'];
          },
        ];
      };
      notifications: {
        Row: {
          body: string | null;
          corporation_id: string | null;
          created_at: string;
          id: string;
          kind: string;
          read_at: string | null;
          title: string;
          user_id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          body?: string | null;
          corporation_id?: string | null;
          created_at?: string;
          id?: string;
          kind: string;
          read_at?: string | null;
          title: string;
          user_id: string;
          workspace_id: string;
        };
        Update: {
          body?: string | null;
          corporation_id?: string | null;
          created_at?: string;
          id?: string;
          kind?: string;
          read_at?: string | null;
          title?: string;
          user_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'notifications_workspace_id_corporation_id_fkey';
            columns: ['workspace_id', 'corporation_id'];
            isOneToOne: false;
            referencedRelation: 'corporations';
            referencedColumns: ['workspace_id', 'id'];
          },
          {
            foreignKeyName: 'notifications_workspace_id_fkey';
            columns: ['workspace_id'];
            isOneToOne: false;
            referencedRelation: 'workspaces';
            referencedColumns: ['id'];
          },
        ];
      };
      opening_balance_lines: {
        Row: {
          amount: number;
          bank_account_id: string | null;
          corporation_id: string;
          created_at: string;
          id: string;
          line_type: string;
          memo: string | null;
          opening_balance_set_id: string;
          shareholder_id: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          bank_account_id?: string | null;
          corporation_id: string;
          created_at?: string;
          id?: string;
          line_type: string;
          memo?: string | null;
          opening_balance_set_id: string;
          shareholder_id?: string | null;
          workspace_id: string;
        };
        Update: {
          amount?: number;
          bank_account_id?: string | null;
          corporation_id?: string;
          created_at?: string;
          id?: string;
          line_type?: string;
          memo?: string | null;
          opening_balance_set_id?: string;
          shareholder_id?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'opening_balance_lines_corporation_id_bank_account_id_fkey';
            columns: ['corporation_id', 'bank_account_id'];
            isOneToOne: false;
            referencedRelation: 'bank_accounts';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'opening_balance_lines_corporation_id_opening_balance_set_i_fkey';
            columns: ['corporation_id', 'opening_balance_set_id'];
            isOneToOne: false;
            referencedRelation: 'opening_balance_sets';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'opening_balance_lines_corporation_id_shareholder_id_fkey';
            columns: ['corporation_id', 'shareholder_id'];
            isOneToOne: false;
            referencedRelation: 'shareholders';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'opening_balance_lines_workspace_id_corporation_id_fkey';
            columns: ['workspace_id', 'corporation_id'];
            isOneToOne: false;
            referencedRelation: 'corporations';
            referencedColumns: ['workspace_id', 'id'];
          },
        ];
      };
      opening_balance_sets: {
        Row: {
          as_of_date: string;
          corporation_id: string;
          created_at: string;
          created_by: string | null;
          deferred_to_accountant: boolean;
          id: string;
          posted_entry_id: string | null;
          status: string;
          updated_at: string;
          updated_by: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          as_of_date: string;
          corporation_id: string;
          created_at?: string;
          created_by?: string | null;
          deferred_to_accountant?: boolean;
          id?: string;
          posted_entry_id?: string | null;
          status?: string;
          updated_at?: string;
          updated_by?: string | null;
          workspace_id: string;
        };
        Update: {
          as_of_date?: string;
          corporation_id?: string;
          created_at?: string;
          created_by?: string | null;
          deferred_to_accountant?: boolean;
          id?: string;
          posted_entry_id?: string | null;
          status?: string;
          updated_at?: string;
          updated_by?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'opening_balance_sets_workspace_id_corporation_id_fkey';
            columns: ['workspace_id', 'corporation_id'];
            isOneToOne: false;
            referencedRelation: 'corporations';
            referencedColumns: ['workspace_id', 'id'];
          },
        ];
      };
      profiles: {
        Row: {
          created_at: string;
          email: string | null;
          full_name: string;
          id: string;
          locale: string;
          timezone: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          email?: string | null;
          full_name?: string;
          id: string;
          locale?: string;
          timezone?: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          email?: string | null;
          full_name?: string;
          id?: string;
          locale?: string;
          timezone?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      shareholders: {
        Row: {
          corporation_id: string;
          created_at: string;
          created_by: string | null;
          id: string;
          name: string;
          status: string;
          updated_at: string;
          updated_by: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          corporation_id: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          name: string;
          status?: string;
          updated_at?: string;
          updated_by?: string | null;
          workspace_id: string;
        };
        Update: {
          corporation_id?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          name?: string;
          status?: string;
          updated_at?: string;
          updated_by?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'shareholders_workspace_id_corporation_id_fkey';
            columns: ['workspace_id', 'corporation_id'];
            isOneToOne: false;
            referencedRelation: 'corporations';
            referencedColumns: ['workspace_id', 'id'];
          },
        ];
      };
      shareholdings: {
        Row: {
          class_is_voting: boolean;
          corporation_id: string;
          created_at: string;
          created_by: string | null;
          effective_from: string;
          effective_to: string | null;
          id: string;
          ownership_percentage: number;
          share_class: string;
          shareholder_id: string;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          class_is_voting?: boolean;
          corporation_id: string;
          created_at?: string;
          created_by?: string | null;
          effective_from: string;
          effective_to?: string | null;
          id?: string;
          ownership_percentage: number;
          share_class: string;
          shareholder_id: string;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          class_is_voting?: boolean;
          corporation_id?: string;
          created_at?: string;
          created_by?: string | null;
          effective_from?: string;
          effective_to?: string | null;
          id?: string;
          ownership_percentage?: number;
          share_class?: string;
          shareholder_id?: string;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'shareholdings_corporation_id_shareholder_id_fkey';
            columns: ['corporation_id', 'shareholder_id'];
            isOneToOne: false;
            referencedRelation: 'shareholders';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'shareholdings_workspace_id_corporation_id_fkey';
            columns: ['workspace_id', 'corporation_id'];
            isOneToOne: false;
            referencedRelation: 'corporations';
            referencedColumns: ['workspace_id', 'id'];
          },
        ];
      };
      suppliers: {
        Row: {
          corporation_id: string;
          created_at: string;
          created_by: string | null;
          email: string | null;
          id: string;
          name: string;
          notes: string | null;
          phone: string | null;
          status: string;
          tax_number: string | null;
          updated_at: string;
          updated_by: string | null;
          website: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          corporation_id: string;
          created_at?: string;
          created_by?: string | null;
          email?: string | null;
          id?: string;
          name: string;
          notes?: string | null;
          phone?: string | null;
          status?: string;
          tax_number?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          website?: string | null;
          workspace_id: string;
        };
        Update: {
          corporation_id?: string;
          created_at?: string;
          created_by?: string | null;
          email?: string | null;
          id?: string;
          name?: string;
          notes?: string | null;
          phone?: string | null;
          status?: string;
          tax_number?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          website?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'suppliers_workspace_id_corporation_id_fkey';
            columns: ['workspace_id', 'corporation_id'];
            isOneToOne: false;
            referencedRelation: 'corporations';
            referencedColumns: ['workspace_id', 'id'];
          },
        ];
      };
      time_entries: {
        Row: {
          client_request_id: string | null;
          contract_id: string;
          corporation_id: string;
          created_at: string;
          created_by: string | null;
          description: string | null;
          entry_date: string;
          id: string;
          is_billable: boolean;
          quantity: number;
          status: string;
          unit: string;
          updated_at: string;
          updated_by: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          client_request_id?: string | null;
          contract_id: string;
          corporation_id: string;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          entry_date: string;
          id?: string;
          is_billable?: boolean;
          quantity: number;
          status?: string;
          unit: string;
          updated_at?: string;
          updated_by?: string | null;
          workspace_id: string;
        };
        Update: {
          client_request_id?: string | null;
          contract_id?: string;
          corporation_id?: string;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          entry_date?: string;
          id?: string;
          is_billable?: boolean;
          quantity?: number;
          status?: string;
          unit?: string;
          updated_at?: string;
          updated_by?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'time_entries_corporation_id_contract_id_fkey';
            columns: ['corporation_id', 'contract_id'];
            isOneToOne: false;
            referencedRelation: 'contracts';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'time_entries_workspace_id_corporation_id_fkey';
            columns: ['workspace_id', 'corporation_id'];
            isOneToOne: false;
            referencedRelation: 'corporations';
            referencedColumns: ['workspace_id', 'id'];
          },
        ];
      };
      workspace_entitlements: {
        Row: {
          entitlements: NonNullable<Json>;
          mode: string;
          plan_key: string;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          entitlements?: NonNullable<Json>;
          mode?: string;
          plan_key?: string;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          entitlements?: NonNullable<Json>;
          mode?: string;
          plan_key?: string;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'workspace_entitlements_workspace_id_fkey';
            columns: ['workspace_id'];
            isOneToOne: true;
            referencedRelation: 'workspaces';
            referencedColumns: ['id'];
          },
        ];
      };
      workspace_members: {
        Row: {
          corporation_scope: string;
          created_at: string;
          id: string;
          joined_at: string;
          removed_at: string | null;
          role: Database['public']['Enums']['member_role'];
          status: string;
          updated_at: string;
          user_id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          corporation_scope?: string;
          created_at?: string;
          id?: string;
          joined_at?: string;
          removed_at?: string | null;
          role: Database['public']['Enums']['member_role'];
          status?: string;
          updated_at?: string;
          user_id: string;
          workspace_id: string;
        };
        Update: {
          corporation_scope?: string;
          created_at?: string;
          id?: string;
          joined_at?: string;
          removed_at?: string | null;
          role?: Database['public']['Enums']['member_role'];
          status?: string;
          updated_at?: string;
          user_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'workspace_members_workspace_id_fkey';
            columns: ['workspace_id'];
            isOneToOne: false;
            referencedRelation: 'workspaces';
            referencedColumns: ['id'];
          },
        ];
      };
      workspaces: {
        Row: {
          created_at: string;
          created_by: string | null;
          id: string;
          name: string;
          settings: NonNullable<Json>;
          slug: string;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          name: string;
          settings?: NonNullable<Json>;
          slug: string;
          status?: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          name?: string;
          settings?: NonNullable<Json>;
          slug?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      audit_log_view: {
        Row: {
          action: string;
          actor_kind: string;
          actor_user_id: string | null;
          after: Json | null;
          before: Json | null;
          corporation_id: string | null;
          created_at: string;
          entity_id: string | null;
          entity_type: string;
          id: number;
          metadata: NonNullable<Json>;
          workspace_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          action?: string | null;
          actor_kind?: string | null;
          actor_user_id?: string | null;
          after?: Json | null;
          before?: Json | null;
          corporation_id?: string | null;
          created_at?: string | null;
          entity_id?: string | null;
          entity_type?: string | null;
          id?: number | null;
          metadata?: Json | null;
          workspace_id?: string | null;
        };
        Update: {
          action?: string | null;
          actor_kind?: string | null;
          actor_user_id?: string | null;
          after?: Json | null;
          before?: Json | null;
          corporation_id?: string | null;
          created_at?: string | null;
          entity_id?: string | null;
          entity_type?: string | null;
          id?: number | null;
          metadata?: Json | null;
          workspace_id?: string | null;
        };
        Relationships: [];
      };
    };
    Functions: {
      accept_invitation: { Args: { p_token: string }; Returns: string };
      approve_support_access: {
        Args: { p_duration_minutes?: number; p_grant_id: string };
        Returns: undefined;
      };
      change_member_role: {
        Args: {
          p_role: Database['public']['Enums']['member_role'];
          p_user_id: string;
          p_workspace_id: string;
        };
        Returns: undefined;
      };
      close_workspace: { Args: { p_workspace_id: string }; Returns: undefined };
      create_corporation: {
        Args: {
          p_business_number?: string;
          p_fiscal_year_end_day?: number;
          p_fiscal_year_end_month?: number;
          p_incorporation_date?: string;
          p_legal_name: string;
          p_operating_name?: string;
          p_province?: string;
          p_timezone?: string;
          p_workspace_id: string;
        };
        Returns: string;
      };
      create_document: {
        Args: {
          p_client_request_id?: string;
          p_content_type: string;
          p_corporation_id: string;
          p_document_type?: string;
          p_file_name: string;
          p_file_size: number;
          p_is_sensitive?: boolean;
        };
        Returns: {
          document_id: string;
          storage_path: string;
        }[];
      };
      create_workspace: { Args: { p_name: string }; Returns: string };
      invite_member: {
        Args: {
          p_corporation_ids?: string[];
          p_corporation_scope?: string;
          p_email: string;
          p_role: Database['public']['Enums']['member_role'];
          p_workspace_id: string;
        };
        Returns: {
          expires_at: string;
          invitation_id: string;
          token: string;
        }[];
      };
      leave_workspace: { Args: { p_workspace_id: string }; Returns: undefined };
      remove_member: { Args: { p_user_id: string; p_workspace_id: string }; Returns: undefined };
      revoke_invitation: { Args: { p_invitation_id: string }; Returns: undefined };
      revoke_support_access: { Args: { p_grant_id: string }; Returns: undefined };
      save_opening_balances: {
        Args: {
          p_as_of_date: string;
          p_corporation_id: string;
          p_deferred: boolean;
          p_lines: Json;
        };
        Returns: string;
      };
      set_gst_method: {
        Args: { p_corporation_id: string; p_effective_from: string; p_method: string };
        Returns: string;
      };
      set_gst_registration: {
        Args: {
          p_corporation_id: string;
          p_effective_from: string;
          p_filing_frequency: string;
          p_gst_hst_number: string;
          p_registered: boolean;
        };
        Returns: string;
      };
      set_member_scope: {
        Args: {
          p_corporation_ids?: string[];
          p_corporation_scope: string;
          p_user_id: string;
          p_workspace_id: string;
        };
        Returns: undefined;
      };
      set_onboarding_step: {
        Args: { p_corporation_id: string; p_state: string; p_step: string };
        Returns: undefined;
      };
      set_payroll_settings: {
        Args: {
          p_corporation_id: string;
          p_effective_from: string;
          p_payroll_account_status: string;
          p_remitter_type: string;
        };
        Returns: string;
      };
      set_shareholding: {
        Args: {
          p_class_is_voting: boolean;
          p_corporation_id: string;
          p_effective_from: string;
          p_ownership_percentage: number;
          p_share_class: string;
          p_shareholder_id: string;
        };
        Returns: string;
      };
      transfer_ownership: {
        Args: { p_to_user_id: string; p_workspace_id: string };
        Returns: undefined;
      };
      update_corporation_settings: {
        Args: { p_corporation_id: string; p_patch: Json };
        Returns: undefined;
      };
      update_document: {
        Args: { p_corporation_id: string; p_document_id: string; p_patch: Json };
        Returns: undefined;
      };
      update_workspace: {
        Args: { p_name?: string; p_settings?: Json; p_workspace_id: string };
        Returns: undefined;
      };
    };
    Enums: {
      member_role: 'owner' | 'admin' | 'bookkeeper' | 'accountant' | 'viewer';
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  workflow: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      close_fiscal_year: {
        Args: {
          p_actor_user_id: string;
          p_client_request_id: string;
          p_corporation_id: string;
          p_fiscal_year_id: string;
          p_reason?: string;
        };
        Returns: string;
      };
      finalize_document: {
        Args: {
          p_accepted: boolean;
          p_actor_user_id: string;
          p_corporation_id: string;
          p_document_id: string;
          p_file_size?: number;
          p_sha256?: string;
        };
        Returns: undefined;
      };
      generate_fiscal_year: {
        Args: {
          p_actor_user_id: string;
          p_corporation_id: string;
          p_end_date?: string;
          p_start_date: string;
        };
        Returns: string;
      };
      lock_period: {
        Args: {
          p_actor_user_id: string;
          p_corporation_id: string;
          p_period_id: string;
          p_reason?: string;
        };
        Returns: string;
      };
      log_auth_event: {
        Args: { p_actor_user_id: string; p_event: string; p_metadata?: Json };
        Returns: undefined;
      };
      rate_limit_hit: {
        Args: { p_key: string; p_limit: number; p_window_seconds: number };
        Returns: boolean;
      };
      relock_period: {
        Args: {
          p_actor_user_id: string;
          p_corporation_id: string;
          p_period_id: string;
          p_reason?: string;
        };
        Returns: string;
      };
      reopen_fiscal_year: {
        Args: {
          p_actor_user_id: string;
          p_allow_earlier_year?: boolean;
          p_client_request_id: string;
          p_corporation_id: string;
          p_fiscal_year_id: string;
          p_reason: string;
        };
        Returns: string;
      };
      unlock_period: {
        Args: {
          p_actor_user_id: string;
          p_corporation_id: string;
          p_period_id: string;
          p_reason: string;
        };
        Returns: string;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] & DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema['Enums'] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema['CompositeTypes'] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      member_role: ['owner', 'admin', 'bookkeeper', 'accountant', 'viewer'],
    },
  },
  workflow: {
    Enums: {},
  },
} as const;
