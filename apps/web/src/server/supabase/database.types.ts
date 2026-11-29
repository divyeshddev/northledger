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
          ledger_account_id: string | null;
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
          ledger_account_id?: string | null;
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
          ledger_account_id?: string | null;
          name?: string;
          status?: string;
          updated_at?: string;
          updated_by?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'bank_accounts_ledger_account_fk';
            columns: ['corporation_id', 'ledger_account_id'];
            isOneToOne: false;
            referencedRelation: 'chart_of_accounts';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'bank_accounts_workspace_id_corporation_id_fkey';
            columns: ['workspace_id', 'corporation_id'];
            isOneToOne: false;
            referencedRelation: 'corporations';
            referencedColumns: ['workspace_id', 'id'];
          },
        ];
      };
      bank_transfers: {
        Row: {
          amount: number;
          client_request_id: string;
          corporation_id: string;
          created_at: string;
          created_by: string | null;
          entry_id: string | null;
          from_account_id: string;
          id: string;
          memo: string | null;
          to_account_id: string;
          transfer_date: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          client_request_id: string;
          corporation_id: string;
          created_at?: string;
          created_by?: string | null;
          entry_id?: string | null;
          from_account_id: string;
          id?: string;
          memo?: string | null;
          to_account_id: string;
          transfer_date: string;
          workspace_id: string;
        };
        Update: {
          amount?: number;
          client_request_id?: string;
          corporation_id?: string;
          created_at?: string;
          created_by?: string | null;
          entry_id?: string | null;
          from_account_id?: string;
          id?: string;
          memo?: string | null;
          to_account_id?: string;
          transfer_date?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'bank_transfers_corporation_id_from_account_id_fkey';
            columns: ['corporation_id', 'from_account_id'];
            isOneToOne: false;
            referencedRelation: 'bank_accounts';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'bank_transfers_corporation_id_to_account_id_fkey';
            columns: ['corporation_id', 'to_account_id'];
            isOneToOne: false;
            referencedRelation: 'bank_accounts';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'bank_transfers_workspace_id_corporation_id_fkey';
            columns: ['workspace_id', 'corporation_id'];
            isOneToOne: false;
            referencedRelation: 'corporations';
            referencedColumns: ['workspace_id', 'id'];
          },
        ];
      };
      capital_assets: {
        Row: {
          acquisition_date: string;
          corporation_id: string;
          cost: number;
          created_at: string;
          description: string;
          disposal_date: string | null;
          disposal_proceeds: number | null;
          id: string;
          source_expense_id: string;
          suggested_cca_class: string | null;
          supplier_id: string | null;
          tax_paid: number;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          acquisition_date: string;
          corporation_id: string;
          cost: number;
          created_at?: string;
          description: string;
          disposal_date?: string | null;
          disposal_proceeds?: number | null;
          id?: string;
          source_expense_id: string;
          suggested_cca_class?: string | null;
          supplier_id?: string | null;
          tax_paid: number;
          workspace_id: string;
        };
        Update: {
          acquisition_date?: string;
          corporation_id?: string;
          cost?: number;
          created_at?: string;
          description?: string;
          disposal_date?: string | null;
          disposal_proceeds?: number | null;
          id?: string;
          source_expense_id?: string;
          suggested_cca_class?: string | null;
          supplier_id?: string | null;
          tax_paid?: number;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'capital_assets_corporation_id_source_expense_id_fkey';
            columns: ['corporation_id', 'source_expense_id'];
            isOneToOne: true;
            referencedRelation: 'expense_balances';
            referencedColumns: ['corporation_id', 'expense_id'];
          },
          {
            foreignKeyName: 'capital_assets_corporation_id_source_expense_id_fkey';
            columns: ['corporation_id', 'source_expense_id'];
            isOneToOne: true;
            referencedRelation: 'expense_overview';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'capital_assets_corporation_id_source_expense_id_fkey';
            columns: ['corporation_id', 'source_expense_id'];
            isOneToOne: true;
            referencedRelation: 'expenses';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'capital_assets_corporation_id_supplier_id_fkey';
            columns: ['corporation_id', 'supplier_id'];
            isOneToOne: false;
            referencedRelation: 'suppliers';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'capital_assets_workspace_id_corporation_id_fkey';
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
          import_batch_id: string | null;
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
          import_batch_id?: string | null;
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
          import_batch_id?: string | null;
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
            foreignKeyName: 'clients_corporation_id_import_batch_id_fkey';
            columns: ['corporation_id', 'import_batch_id'];
            isOneToOne: false;
            referencedRelation: 'import_batches';
            referencedColumns: ['corporation_id', 'id'];
          },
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
      credit_note_applications: {
        Row: {
          amount: number;
          applied_on: string;
          at_issue: boolean;
          client_request_id: string;
          corporation_id: string;
          created_at: string;
          created_by: string | null;
          credit_note_id: string;
          entry_id: string | null;
          id: string;
          invoice_id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          applied_on: string;
          at_issue: boolean;
          client_request_id: string;
          corporation_id: string;
          created_at?: string;
          created_by?: string | null;
          credit_note_id: string;
          entry_id?: string | null;
          id?: string;
          invoice_id: string;
          workspace_id: string;
        };
        Update: {
          amount?: number;
          applied_on?: string;
          at_issue?: boolean;
          client_request_id?: string;
          corporation_id?: string;
          created_at?: string;
          created_by?: string | null;
          credit_note_id?: string;
          entry_id?: string | null;
          id?: string;
          invoice_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'credit_note_applications_corporation_id_credit_note_id_fkey';
            columns: ['corporation_id', 'credit_note_id'];
            isOneToOne: false;
            referencedRelation: 'credit_note_unapplied';
            referencedColumns: ['corporation_id', 'credit_note_id'];
          },
          {
            foreignKeyName: 'credit_note_applications_corporation_id_credit_note_id_fkey';
            columns: ['corporation_id', 'credit_note_id'];
            isOneToOne: false;
            referencedRelation: 'credit_notes';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'credit_note_applications_corporation_id_invoice_id_fkey';
            columns: ['corporation_id', 'invoice_id'];
            isOneToOne: false;
            referencedRelation: 'invoice_balances';
            referencedColumns: ['corporation_id', 'invoice_id'];
          },
          {
            foreignKeyName: 'credit_note_applications_corporation_id_invoice_id_fkey';
            columns: ['corporation_id', 'invoice_id'];
            isOneToOne: false;
            referencedRelation: 'invoice_overview';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'credit_note_applications_corporation_id_invoice_id_fkey';
            columns: ['corporation_id', 'invoice_id'];
            isOneToOne: false;
            referencedRelation: 'invoices';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'credit_note_applications_workspace_id_corporation_id_fkey';
            columns: ['workspace_id', 'corporation_id'];
            isOneToOne: false;
            referencedRelation: 'corporations';
            referencedColumns: ['workspace_id', 'id'];
          },
        ];
      };
      credit_note_lines: {
        Row: {
          corporation_id: string;
          credit_note_id: string;
          description: string;
          id: string;
          line_no: number;
          line_total: number;
          quantity: number;
          revenue_account_id: string;
          tax_amount: number;
          tax_code: string;
          tax_rate: number;
          unit_price: number;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          corporation_id: string;
          credit_note_id: string;
          description: string;
          id?: string;
          line_no: number;
          line_total: number;
          quantity: number;
          revenue_account_id: string;
          tax_amount?: number;
          tax_code: string;
          tax_rate?: number;
          unit_price: number;
          workspace_id: string;
        };
        Update: {
          corporation_id?: string;
          credit_note_id?: string;
          description?: string;
          id?: string;
          line_no?: number;
          line_total?: number;
          quantity?: number;
          revenue_account_id?: string;
          tax_amount?: number;
          tax_code?: string;
          tax_rate?: number;
          unit_price?: number;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'credit_note_lines_corporation_id_credit_note_id_fkey';
            columns: ['corporation_id', 'credit_note_id'];
            isOneToOne: false;
            referencedRelation: 'credit_note_unapplied';
            referencedColumns: ['corporation_id', 'credit_note_id'];
          },
          {
            foreignKeyName: 'credit_note_lines_corporation_id_credit_note_id_fkey';
            columns: ['corporation_id', 'credit_note_id'];
            isOneToOne: false;
            referencedRelation: 'credit_notes';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'credit_note_lines_corporation_id_revenue_account_id_fkey';
            columns: ['corporation_id', 'revenue_account_id'];
            isOneToOne: false;
            referencedRelation: 'chart_of_accounts';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'credit_note_lines_workspace_id_corporation_id_fkey';
            columns: ['workspace_id', 'corporation_id'];
            isOneToOne: false;
            referencedRelation: 'corporations';
            referencedColumns: ['workspace_id', 'id'];
          },
        ];
      };
      credit_notes: {
        Row: {
          client_id: string;
          client_request_id: string | null;
          corporation_id: string;
          created_at: string;
          created_by: string | null;
          credit_note_number: string | null;
          id: string;
          invoice_id: string;
          issue_date: string;
          issue_entry_id: string | null;
          issued_at: string | null;
          reason: string;
          row_version: number;
          status: string;
          subtotal: number;
          tax_total: number;
          total: number;
          updated_at: string;
          updated_by: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          client_id: string;
          client_request_id?: string | null;
          corporation_id: string;
          created_at?: string;
          created_by?: string | null;
          credit_note_number?: string | null;
          id?: string;
          invoice_id: string;
          issue_date: string;
          issue_entry_id?: string | null;
          issued_at?: string | null;
          reason: string;
          row_version?: number;
          status?: string;
          subtotal?: number;
          tax_total?: number;
          total?: number;
          updated_at?: string;
          updated_by?: string | null;
          workspace_id: string;
        };
        Update: {
          client_id?: string;
          client_request_id?: string | null;
          corporation_id?: string;
          created_at?: string;
          created_by?: string | null;
          credit_note_number?: string | null;
          id?: string;
          invoice_id?: string;
          issue_date?: string;
          issue_entry_id?: string | null;
          issued_at?: string | null;
          reason?: string;
          row_version?: number;
          status?: string;
          subtotal?: number;
          tax_total?: number;
          total?: number;
          updated_at?: string;
          updated_by?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'credit_notes_corporation_id_client_id_fkey';
            columns: ['corporation_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'credit_notes_corporation_id_invoice_id_fkey';
            columns: ['corporation_id', 'invoice_id'];
            isOneToOne: false;
            referencedRelation: 'invoice_balances';
            referencedColumns: ['corporation_id', 'invoice_id'];
          },
          {
            foreignKeyName: 'credit_notes_corporation_id_invoice_id_fkey';
            columns: ['corporation_id', 'invoice_id'];
            isOneToOne: false;
            referencedRelation: 'invoice_overview';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'credit_notes_corporation_id_invoice_id_fkey';
            columns: ['corporation_id', 'invoice_id'];
            isOneToOne: false;
            referencedRelation: 'invoices';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'credit_notes_workspace_id_corporation_id_fkey';
            columns: ['workspace_id', 'corporation_id'];
            isOneToOne: false;
            referencedRelation: 'corporations';
            referencedColumns: ['workspace_id', 'id'];
          },
        ];
      };
      device_tokens: {
        Row: {
          app_version: string | null;
          created_at: string;
          device_name: string | null;
          id: string;
          last_seen_at: string;
          platform: string;
          revoked_at: string | null;
          token: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          app_version?: string | null;
          created_at?: string;
          device_name?: string | null;
          id?: string;
          last_seen_at?: string;
          platform: string;
          revoked_at?: string | null;
          token: string;
          user_id: string;
        };
        Update: {
          app_version?: string | null;
          created_at?: string;
          device_name?: string | null;
          id?: string;
          last_seen_at?: string;
          platform?: string;
          revoked_at?: string | null;
          token?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      dividend_distributions: {
        Row: {
          cancel_declare_entry_id: string | null;
          cancel_reason: string | null;
          cancel_settle_entry_id: string | null;
          cancelled_on: string | null;
          client_request_id: string | null;
          corporation_id: string;
          created_at: string;
          created_by: string | null;
          declaration_date: string;
          declare_entry_id: string | null;
          dividend_type: string;
          gross_amount: number;
          id: string;
          notes: string | null;
          payment_date: string;
          payment_reference: string | null;
          settle_entry_id: string | null;
          settlement_bank_account_id: string | null;
          settlement_method: string | null;
          shareholder_id: string;
          status: string;
          supporting_document_id: string | null;
          t5_status: string;
          tax_year: number;
          updated_at: string;
          updated_by: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          cancel_declare_entry_id?: string | null;
          cancel_reason?: string | null;
          cancel_settle_entry_id?: string | null;
          cancelled_on?: string | null;
          client_request_id?: string | null;
          corporation_id: string;
          created_at?: string;
          created_by?: string | null;
          declaration_date: string;
          declare_entry_id?: string | null;
          dividend_type: string;
          gross_amount: number;
          id?: string;
          notes?: string | null;
          payment_date: string;
          payment_reference?: string | null;
          settle_entry_id?: string | null;
          settlement_bank_account_id?: string | null;
          settlement_method?: string | null;
          shareholder_id: string;
          status?: string;
          supporting_document_id?: string | null;
          t5_status?: string;
          tax_year: number;
          updated_at?: string;
          updated_by?: string | null;
          workspace_id: string;
        };
        Update: {
          cancel_declare_entry_id?: string | null;
          cancel_reason?: string | null;
          cancel_settle_entry_id?: string | null;
          cancelled_on?: string | null;
          client_request_id?: string | null;
          corporation_id?: string;
          created_at?: string;
          created_by?: string | null;
          declaration_date?: string;
          declare_entry_id?: string | null;
          dividend_type?: string;
          gross_amount?: number;
          id?: string;
          notes?: string | null;
          payment_date?: string;
          payment_reference?: string | null;
          settle_entry_id?: string | null;
          settlement_bank_account_id?: string | null;
          settlement_method?: string | null;
          shareholder_id?: string;
          status?: string;
          supporting_document_id?: string | null;
          t5_status?: string;
          tax_year?: number;
          updated_at?: string;
          updated_by?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'dividend_distributions_corporation_id_settlement_bank_acco_fkey';
            columns: ['corporation_id', 'settlement_bank_account_id'];
            isOneToOne: false;
            referencedRelation: 'bank_accounts';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'dividend_distributions_corporation_id_shareholder_id_fkey';
            columns: ['corporation_id', 'shareholder_id'];
            isOneToOne: false;
            referencedRelation: 'shareholders';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'dividend_distributions_corporation_id_supporting_document__fkey';
            columns: ['corporation_id', 'supporting_document_id'];
            isOneToOne: false;
            referencedRelation: 'documents';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'dividend_distributions_workspace_id_corporation_id_fkey';
            columns: ['workspace_id', 'corporation_id'];
            isOneToOne: false;
            referencedRelation: 'corporations';
            referencedColumns: ['workspace_id', 'id'];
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
      employees: {
        Row: {
          compensation_arrangement: string;
          corporation_id: string;
          created_at: string;
          created_by: string | null;
          email: string | null;
          employment_type: string;
          end_date: string | null;
          full_name: string;
          id: string;
          notes: string | null;
          pay_frequency: string;
          province_of_employment: string;
          role_title: string | null;
          shareholder_id: string | null;
          start_date: string | null;
          status: string;
          updated_at: string;
          updated_by: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          compensation_arrangement?: string;
          corporation_id: string;
          created_at?: string;
          created_by?: string | null;
          email?: string | null;
          employment_type?: string;
          end_date?: string | null;
          full_name: string;
          id?: string;
          notes?: string | null;
          pay_frequency?: string;
          province_of_employment: string;
          role_title?: string | null;
          shareholder_id?: string | null;
          start_date?: string | null;
          status?: string;
          updated_at?: string;
          updated_by?: string | null;
          workspace_id: string;
        };
        Update: {
          compensation_arrangement?: string;
          corporation_id?: string;
          created_at?: string;
          created_by?: string | null;
          email?: string | null;
          employment_type?: string;
          end_date?: string | null;
          full_name?: string;
          id?: string;
          notes?: string | null;
          pay_frequency?: string;
          province_of_employment?: string;
          role_title?: string | null;
          shareholder_id?: string | null;
          start_date?: string | null;
          status?: string;
          updated_at?: string;
          updated_by?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'employees_corporation_id_shareholder_id_fkey';
            columns: ['corporation_id', 'shareholder_id'];
            isOneToOne: false;
            referencedRelation: 'shareholders';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'employees_workspace_id_corporation_id_fkey';
            columns: ['workspace_id', 'corporation_id'];
            isOneToOne: false;
            referencedRelation: 'corporations';
            referencedColumns: ['workspace_id', 'id'];
          },
        ];
      };
      expense_categories: {
        Row: {
          corporation_id: string;
          created_at: string;
          default_classification: string;
          group_name: string;
          id: string;
          is_meal: boolean;
          is_system: boolean;
          ledger_account_id: string;
          name: string;
          status: string;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          corporation_id: string;
          created_at?: string;
          default_classification?: string;
          group_name: string;
          id?: string;
          is_meal?: boolean;
          is_system?: boolean;
          ledger_account_id: string;
          name: string;
          status?: string;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          corporation_id?: string;
          created_at?: string;
          default_classification?: string;
          group_name?: string;
          id?: string;
          is_meal?: boolean;
          is_system?: boolean;
          ledger_account_id?: string;
          name?: string;
          status?: string;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'expense_categories_corporation_id_ledger_account_id_fkey';
            columns: ['corporation_id', 'ledger_account_id'];
            isOneToOne: false;
            referencedRelation: 'chart_of_accounts';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'expense_categories_workspace_id_corporation_id_fkey';
            columns: ['workspace_id', 'corporation_id'];
            isOneToOne: false;
            referencedRelation: 'corporations';
            referencedColumns: ['workspace_id', 'id'];
          },
        ];
      };
      expense_documents: {
        Row: {
          corporation_id: string;
          created_at: string;
          document_id: string;
          expense_id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          corporation_id: string;
          created_at?: string;
          document_id: string;
          expense_id: string;
          workspace_id: string;
        };
        Update: {
          corporation_id?: string;
          created_at?: string;
          document_id?: string;
          expense_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'expense_documents_corporation_id_document_id_fkey';
            columns: ['corporation_id', 'document_id'];
            isOneToOne: false;
            referencedRelation: 'documents';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'expense_documents_corporation_id_expense_id_fkey';
            columns: ['corporation_id', 'expense_id'];
            isOneToOne: false;
            referencedRelation: 'expense_balances';
            referencedColumns: ['corporation_id', 'expense_id'];
          },
          {
            foreignKeyName: 'expense_documents_corporation_id_expense_id_fkey';
            columns: ['corporation_id', 'expense_id'];
            isOneToOne: false;
            referencedRelation: 'expense_overview';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'expense_documents_corporation_id_expense_id_fkey';
            columns: ['corporation_id', 'expense_id'];
            isOneToOne: false;
            referencedRelation: 'expenses';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'expense_documents_workspace_id_corporation_id_fkey';
            columns: ['workspace_id', 'corporation_id'];
            isOneToOne: false;
            referencedRelation: 'corporations';
            referencedColumns: ['workspace_id', 'id'];
          },
        ];
      };
      expense_payments: {
        Row: {
          amount: number;
          bank_account_id: string;
          client_request_id: string;
          corporation_id: string;
          created_at: string;
          created_by: string | null;
          entry_id: string | null;
          expense_id: string;
          id: string;
          payment_date: string;
          reference: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          bank_account_id: string;
          client_request_id: string;
          corporation_id: string;
          created_at?: string;
          created_by?: string | null;
          entry_id?: string | null;
          expense_id: string;
          id?: string;
          payment_date: string;
          reference?: string | null;
          workspace_id: string;
        };
        Update: {
          amount?: number;
          bank_account_id?: string;
          client_request_id?: string;
          corporation_id?: string;
          created_at?: string;
          created_by?: string | null;
          entry_id?: string | null;
          expense_id?: string;
          id?: string;
          payment_date?: string;
          reference?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'expense_payments_corporation_id_bank_account_id_fkey';
            columns: ['corporation_id', 'bank_account_id'];
            isOneToOne: false;
            referencedRelation: 'bank_accounts';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'expense_payments_corporation_id_expense_id_fkey';
            columns: ['corporation_id', 'expense_id'];
            isOneToOne: false;
            referencedRelation: 'expense_balances';
            referencedColumns: ['corporation_id', 'expense_id'];
          },
          {
            foreignKeyName: 'expense_payments_corporation_id_expense_id_fkey';
            columns: ['corporation_id', 'expense_id'];
            isOneToOne: false;
            referencedRelation: 'expense_overview';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'expense_payments_corporation_id_expense_id_fkey';
            columns: ['corporation_id', 'expense_id'];
            isOneToOne: false;
            referencedRelation: 'expenses';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'expense_payments_workspace_id_corporation_id_fkey';
            columns: ['workspace_id', 'corporation_id'];
            isOneToOne: false;
            referencedRelation: 'corporations';
            referencedColumns: ['workspace_id', 'id'];
          },
        ];
      };
      expenses: {
        Row: {
          amount_before_tax: number;
          business_use_percentage: number;
          category_id: string;
          charged_shareholder_id: string | null;
          classification: string;
          client_id: string | null;
          client_request_id: string | null;
          contract_id: string | null;
          corporation_id: string;
          created_at: string;
          created_by: string | null;
          deductible_percentage: number;
          description: string;
          expense_amount: number;
          expense_date: string;
          id: string;
          itc_amount: number;
          itc_eligible_percentage: number;
          notes: string | null;
          paid_by_bank_account_id: string | null;
          paid_by_shareholder_id: string | null;
          paid_by_type: string;
          payment_date: string | null;
          personal_amount: number;
          personal_share_treatment: string;
          posted_entry_id: string | null;
          review_status: string;
          row_version: number;
          status: string;
          supplier_id: string | null;
          supplier_reference: string | null;
          tax_amount: number;
          tax_code: string;
          total_amount: number;
          updated_at: string;
          updated_by: string | null;
          vehicle_id: string | null;
          void_entry_id: string | null;
          void_reason: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount_before_tax: number;
          business_use_percentage?: number;
          category_id: string;
          charged_shareholder_id?: string | null;
          classification?: string;
          client_id?: string | null;
          client_request_id?: string | null;
          contract_id?: string | null;
          corporation_id: string;
          created_at?: string;
          created_by?: string | null;
          deductible_percentage?: number;
          description: string;
          expense_amount?: number;
          expense_date: string;
          id?: string;
          itc_amount?: number;
          itc_eligible_percentage?: number;
          notes?: string | null;
          paid_by_bank_account_id?: string | null;
          paid_by_shareholder_id?: string | null;
          paid_by_type: string;
          payment_date?: string | null;
          personal_amount?: number;
          personal_share_treatment?: string;
          posted_entry_id?: string | null;
          review_status?: string;
          row_version?: number;
          status?: string;
          supplier_id?: string | null;
          supplier_reference?: string | null;
          tax_amount?: number;
          tax_code?: string;
          total_amount: number;
          updated_at?: string;
          updated_by?: string | null;
          vehicle_id?: string | null;
          void_entry_id?: string | null;
          void_reason?: string | null;
          workspace_id: string;
        };
        Update: {
          amount_before_tax?: number;
          business_use_percentage?: number;
          category_id?: string;
          charged_shareholder_id?: string | null;
          classification?: string;
          client_id?: string | null;
          client_request_id?: string | null;
          contract_id?: string | null;
          corporation_id?: string;
          created_at?: string;
          created_by?: string | null;
          deductible_percentage?: number;
          description?: string;
          expense_amount?: number;
          expense_date?: string;
          id?: string;
          itc_amount?: number;
          itc_eligible_percentage?: number;
          notes?: string | null;
          paid_by_bank_account_id?: string | null;
          paid_by_shareholder_id?: string | null;
          paid_by_type?: string;
          payment_date?: string | null;
          personal_amount?: number;
          personal_share_treatment?: string;
          posted_entry_id?: string | null;
          review_status?: string;
          row_version?: number;
          status?: string;
          supplier_id?: string | null;
          supplier_reference?: string | null;
          tax_amount?: number;
          tax_code?: string;
          total_amount?: number;
          updated_at?: string;
          updated_by?: string | null;
          vehicle_id?: string | null;
          void_entry_id?: string | null;
          void_reason?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'expenses_corporation_id_category_id_fkey';
            columns: ['corporation_id', 'category_id'];
            isOneToOne: false;
            referencedRelation: 'expense_categories';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'expenses_corporation_id_charged_shareholder_id_fkey';
            columns: ['corporation_id', 'charged_shareholder_id'];
            isOneToOne: false;
            referencedRelation: 'shareholders';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'expenses_corporation_id_client_id_fkey';
            columns: ['corporation_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'expenses_corporation_id_contract_id_fkey';
            columns: ['corporation_id', 'contract_id'];
            isOneToOne: false;
            referencedRelation: 'contracts';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'expenses_corporation_id_paid_by_bank_account_id_fkey';
            columns: ['corporation_id', 'paid_by_bank_account_id'];
            isOneToOne: false;
            referencedRelation: 'bank_accounts';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'expenses_corporation_id_paid_by_shareholder_id_fkey';
            columns: ['corporation_id', 'paid_by_shareholder_id'];
            isOneToOne: false;
            referencedRelation: 'shareholders';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'expenses_corporation_id_supplier_id_fkey';
            columns: ['corporation_id', 'supplier_id'];
            isOneToOne: false;
            referencedRelation: 'suppliers';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'expenses_vehicle_fk';
            columns: ['corporation_id', 'vehicle_id'];
            isOneToOne: false;
            referencedRelation: 'vehicles';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'expenses_workspace_id_corporation_id_fkey';
            columns: ['workspace_id', 'corporation_id'];
            isOneToOne: false;
            referencedRelation: 'corporations';
            referencedColumns: ['workspace_id', 'id'];
          },
        ];
      };
      gst_hst_payments: {
        Row: {
          amount: number;
          bank_account_id: string;
          client_request_id: string;
          corporation_id: string;
          created_at: string;
          created_by: string | null;
          entry_id: string | null;
          id: string;
          kind: string;
          payment_date: string;
          period_id: string | null;
          reference: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          bank_account_id: string;
          client_request_id: string;
          corporation_id: string;
          created_at?: string;
          created_by?: string | null;
          entry_id?: string | null;
          id?: string;
          kind: string;
          payment_date: string;
          period_id?: string | null;
          reference?: string | null;
          workspace_id: string;
        };
        Update: {
          amount?: number;
          bank_account_id?: string;
          client_request_id?: string;
          corporation_id?: string;
          created_at?: string;
          created_by?: string | null;
          entry_id?: string | null;
          id?: string;
          kind?: string;
          payment_date?: string;
          period_id?: string | null;
          reference?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'gst_hst_payments_corporation_id_bank_account_id_fkey';
            columns: ['corporation_id', 'bank_account_id'];
            isOneToOne: false;
            referencedRelation: 'bank_accounts';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'gst_hst_payments_corporation_id_period_id_fkey';
            columns: ['corporation_id', 'period_id'];
            isOneToOne: false;
            referencedRelation: 'gst_hst_period_overview';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'gst_hst_payments_corporation_id_period_id_fkey';
            columns: ['corporation_id', 'period_id'];
            isOneToOne: false;
            referencedRelation: 'gst_hst_periods';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'gst_hst_payments_workspace_id_corporation_id_fkey';
            columns: ['workspace_id', 'corporation_id'];
            isOneToOne: false;
            referencedRelation: 'corporations';
            referencedColumns: ['workspace_id', 'id'];
          },
        ];
      };
      gst_hst_periods: {
        Row: {
          client_request_id: string | null;
          confirmation_number: string | null;
          corporation_id: string;
          created_at: string;
          created_by: string | null;
          filed_at: string | null;
          filed_by: string | null;
          filed_on: string | null;
          filing_due_date: string;
          filing_entry_id: string | null;
          frequency: string;
          id: string;
          itc_claimed: number | null;
          method: string | null;
          net_tax: number | null;
          notes: string | null;
          period_end: string;
          period_start: string;
          quick_estimate: number | null;
          quick_remittance: number | null;
          rule_versions: Json | null;
          sales_total: number | null;
          snapshot: Json | null;
          status: string;
          tax_collected: number | null;
          updated_at: string;
          updated_by: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          client_request_id?: string | null;
          confirmation_number?: string | null;
          corporation_id: string;
          created_at?: string;
          created_by?: string | null;
          filed_at?: string | null;
          filed_by?: string | null;
          filed_on?: string | null;
          filing_due_date: string;
          filing_entry_id?: string | null;
          frequency: string;
          id?: string;
          itc_claimed?: number | null;
          method?: string | null;
          net_tax?: number | null;
          notes?: string | null;
          period_end: string;
          period_start: string;
          quick_estimate?: number | null;
          quick_remittance?: number | null;
          rule_versions?: Json | null;
          sales_total?: number | null;
          snapshot?: Json | null;
          status?: string;
          tax_collected?: number | null;
          updated_at?: string;
          updated_by?: string | null;
          workspace_id: string;
        };
        Update: {
          client_request_id?: string | null;
          confirmation_number?: string | null;
          corporation_id?: string;
          created_at?: string;
          created_by?: string | null;
          filed_at?: string | null;
          filed_by?: string | null;
          filed_on?: string | null;
          filing_due_date?: string;
          filing_entry_id?: string | null;
          frequency?: string;
          id?: string;
          itc_claimed?: number | null;
          method?: string | null;
          net_tax?: number | null;
          notes?: string | null;
          period_end?: string;
          period_start?: string;
          quick_estimate?: number | null;
          quick_remittance?: number | null;
          rule_versions?: Json | null;
          sales_total?: number | null;
          snapshot?: Json | null;
          status?: string;
          tax_collected?: number | null;
          updated_at?: string;
          updated_by?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'gst_hst_periods_workspace_id_corporation_id_fkey';
            columns: ['workspace_id', 'corporation_id'];
            isOneToOne: false;
            referencedRelation: 'corporations';
            referencedColumns: ['workspace_id', 'id'];
          },
        ];
      };
      import_batches: {
        Row: {
          corporation_id: string;
          created_at: string;
          created_by: string | null;
          entity: string;
          file_name: string;
          id: string;
          reverted_at: string | null;
          reverted_by: string | null;
          rows_imported: number;
          rows_kept: number | null;
          rows_received: number;
          rows_removed: number | null;
          rows_skipped: number;
          status: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          corporation_id: string;
          created_at?: string;
          created_by?: string | null;
          entity: string;
          file_name: string;
          id?: string;
          reverted_at?: string | null;
          reverted_by?: string | null;
          rows_imported: number;
          rows_kept?: number | null;
          rows_received: number;
          rows_removed?: number | null;
          rows_skipped: number;
          status?: string;
          workspace_id: string;
        };
        Update: {
          corporation_id?: string;
          created_at?: string;
          created_by?: string | null;
          entity?: string;
          file_name?: string;
          id?: string;
          reverted_at?: string | null;
          reverted_by?: string | null;
          rows_imported?: number;
          rows_kept?: number | null;
          rows_received?: number;
          rows_removed?: number | null;
          rows_skipped?: number;
          status?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'import_batches_workspace_id_corporation_id_fkey';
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
      invoice_lines: {
        Row: {
          corporation_id: string;
          description: string;
          id: string;
          invoice_id: string;
          line_no: number;
          line_total: number;
          quantity: number;
          revenue_account_id: string;
          tax_amount: number;
          tax_code: string;
          tax_rate: number;
          unit_price: number;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          corporation_id: string;
          description: string;
          id?: string;
          invoice_id: string;
          line_no: number;
          line_total: number;
          quantity: number;
          revenue_account_id: string;
          tax_amount?: number;
          tax_code: string;
          tax_rate?: number;
          unit_price: number;
          workspace_id: string;
        };
        Update: {
          corporation_id?: string;
          description?: string;
          id?: string;
          invoice_id?: string;
          line_no?: number;
          line_total?: number;
          quantity?: number;
          revenue_account_id?: string;
          tax_amount?: number;
          tax_code?: string;
          tax_rate?: number;
          unit_price?: number;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'invoice_lines_corporation_id_invoice_id_fkey';
            columns: ['corporation_id', 'invoice_id'];
            isOneToOne: false;
            referencedRelation: 'invoice_balances';
            referencedColumns: ['corporation_id', 'invoice_id'];
          },
          {
            foreignKeyName: 'invoice_lines_corporation_id_invoice_id_fkey';
            columns: ['corporation_id', 'invoice_id'];
            isOneToOne: false;
            referencedRelation: 'invoice_overview';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'invoice_lines_corporation_id_invoice_id_fkey';
            columns: ['corporation_id', 'invoice_id'];
            isOneToOne: false;
            referencedRelation: 'invoices';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'invoice_lines_corporation_id_revenue_account_id_fkey';
            columns: ['corporation_id', 'revenue_account_id'];
            isOneToOne: false;
            referencedRelation: 'chart_of_accounts';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'invoice_lines_workspace_id_corporation_id_fkey';
            columns: ['workspace_id', 'corporation_id'];
            isOneToOne: false;
            referencedRelation: 'corporations';
            referencedColumns: ['workspace_id', 'id'];
          },
        ];
      };
      invoice_time_entries: {
        Row: {
          corporation_id: string;
          invoice_id: string;
          invoice_line_id: string;
          time_entry_id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          corporation_id: string;
          invoice_id: string;
          invoice_line_id: string;
          time_entry_id: string;
          workspace_id: string;
        };
        Update: {
          corporation_id?: string;
          invoice_id?: string;
          invoice_line_id?: string;
          time_entry_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'invoice_time_entries_corporation_id_invoice_id_fkey';
            columns: ['corporation_id', 'invoice_id'];
            isOneToOne: false;
            referencedRelation: 'invoice_balances';
            referencedColumns: ['corporation_id', 'invoice_id'];
          },
          {
            foreignKeyName: 'invoice_time_entries_corporation_id_invoice_id_fkey';
            columns: ['corporation_id', 'invoice_id'];
            isOneToOne: false;
            referencedRelation: 'invoice_overview';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'invoice_time_entries_corporation_id_invoice_id_fkey';
            columns: ['corporation_id', 'invoice_id'];
            isOneToOne: false;
            referencedRelation: 'invoices';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'invoice_time_entries_corporation_id_invoice_line_id_fkey';
            columns: ['corporation_id', 'invoice_line_id'];
            isOneToOne: false;
            referencedRelation: 'invoice_lines';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'invoice_time_entries_corporation_id_time_entry_id_fkey';
            columns: ['corporation_id', 'time_entry_id'];
            isOneToOne: true;
            referencedRelation: 'time_entries';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'invoice_time_entries_workspace_id_corporation_id_fkey';
            columns: ['workspace_id', 'corporation_id'];
            isOneToOne: false;
            referencedRelation: 'corporations';
            referencedColumns: ['workspace_id', 'id'];
          },
        ];
      };
      invoice_write_offs: {
        Row: {
          amount: number;
          client_request_id: string;
          corporation_id: string;
          created_at: string;
          created_by: string | null;
          entry_id: string | null;
          id: string;
          invoice_id: string;
          reason: string;
          review_status: string;
          reviewed_at: string | null;
          reviewed_by: string | null;
          workspace_id: string;
          written_off_on: string;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          client_request_id: string;
          corporation_id: string;
          created_at?: string;
          created_by?: string | null;
          entry_id?: string | null;
          id?: string;
          invoice_id: string;
          reason: string;
          review_status?: string;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          workspace_id: string;
          written_off_on: string;
        };
        Update: {
          amount?: number;
          client_request_id?: string;
          corporation_id?: string;
          created_at?: string;
          created_by?: string | null;
          entry_id?: string | null;
          id?: string;
          invoice_id?: string;
          reason?: string;
          review_status?: string;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          workspace_id?: string;
          written_off_on?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'invoice_write_offs_corporation_id_invoice_id_fkey';
            columns: ['corporation_id', 'invoice_id'];
            isOneToOne: false;
            referencedRelation: 'invoice_balances';
            referencedColumns: ['corporation_id', 'invoice_id'];
          },
          {
            foreignKeyName: 'invoice_write_offs_corporation_id_invoice_id_fkey';
            columns: ['corporation_id', 'invoice_id'];
            isOneToOne: false;
            referencedRelation: 'invoice_overview';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'invoice_write_offs_corporation_id_invoice_id_fkey';
            columns: ['corporation_id', 'invoice_id'];
            isOneToOne: false;
            referencedRelation: 'invoices';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'invoice_write_offs_workspace_id_corporation_id_fkey';
            columns: ['workspace_id', 'corporation_id'];
            isOneToOne: false;
            referencedRelation: 'corporations';
            referencedColumns: ['workspace_id', 'id'];
          },
        ];
      };
      invoices: {
        Row: {
          client_id: string;
          client_request_id: string | null;
          contract_id: string | null;
          corporation_id: string;
          created_at: string;
          created_by: string | null;
          due_date: string;
          id: string;
          invoice_number: string | null;
          issue_date: string;
          issue_entry_id: string | null;
          issued_at: string | null;
          issued_by: string | null;
          issued_snapshot: Json | null;
          notes: string | null;
          payment_terms_days: number;
          place_of_supply_province: string | null;
          recurring_period_key: string | null;
          recurring_source_contract_id: string | null;
          row_version: number;
          sent_at: string | null;
          service_period_end: string | null;
          service_period_start: string | null;
          status: string;
          subtotal: number;
          tax_total: number;
          total: number;
          updated_at: string;
          updated_by: string | null;
          void_entry_id: string | null;
          void_reason: string | null;
          voided_at: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          client_id: string;
          client_request_id?: string | null;
          contract_id?: string | null;
          corporation_id: string;
          created_at?: string;
          created_by?: string | null;
          due_date: string;
          id?: string;
          invoice_number?: string | null;
          issue_date: string;
          issue_entry_id?: string | null;
          issued_at?: string | null;
          issued_by?: string | null;
          issued_snapshot?: Json | null;
          notes?: string | null;
          payment_terms_days?: number;
          place_of_supply_province?: string | null;
          recurring_period_key?: string | null;
          recurring_source_contract_id?: string | null;
          row_version?: number;
          sent_at?: string | null;
          service_period_end?: string | null;
          service_period_start?: string | null;
          status?: string;
          subtotal?: number;
          tax_total?: number;
          total?: number;
          updated_at?: string;
          updated_by?: string | null;
          void_entry_id?: string | null;
          void_reason?: string | null;
          voided_at?: string | null;
          workspace_id: string;
        };
        Update: {
          client_id?: string;
          client_request_id?: string | null;
          contract_id?: string | null;
          corporation_id?: string;
          created_at?: string;
          created_by?: string | null;
          due_date?: string;
          id?: string;
          invoice_number?: string | null;
          issue_date?: string;
          issue_entry_id?: string | null;
          issued_at?: string | null;
          issued_by?: string | null;
          issued_snapshot?: Json | null;
          notes?: string | null;
          payment_terms_days?: number;
          place_of_supply_province?: string | null;
          recurring_period_key?: string | null;
          recurring_source_contract_id?: string | null;
          row_version?: number;
          sent_at?: string | null;
          service_period_end?: string | null;
          service_period_start?: string | null;
          status?: string;
          subtotal?: number;
          tax_total?: number;
          total?: number;
          updated_at?: string;
          updated_by?: string | null;
          void_entry_id?: string | null;
          void_reason?: string | null;
          voided_at?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'invoices_corporation_id_client_id_fkey';
            columns: ['corporation_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'invoices_corporation_id_contract_id_fkey';
            columns: ['corporation_id', 'contract_id'];
            isOneToOne: false;
            referencedRelation: 'contracts';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'invoices_corporation_id_recurring_source_contract_id_fkey';
            columns: ['corporation_id', 'recurring_source_contract_id'];
            isOneToOne: false;
            referencedRelation: 'contracts';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'invoices_workspace_id_corporation_id_fkey';
            columns: ['workspace_id', 'corporation_id'];
            isOneToOne: false;
            referencedRelation: 'corporations';
            referencedColumns: ['workspace_id', 'id'];
          },
        ];
      };
      mileage_logs: {
        Row: {
          business_km: number;
          client_id: string | null;
          client_request_id: string | null;
          contract_id: string | null;
          corporation_id: string;
          created_at: string;
          created_by: string | null;
          destination: string | null;
          distance_km: number | null;
          id: string;
          log_date: string;
          notes: string | null;
          odometer_end: number;
          odometer_start: number;
          purpose: string | null;
          reimbursement_id: string | null;
          source: string;
          start_location: string | null;
          updated_at: string;
          vehicle_id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          business_km: number;
          client_id?: string | null;
          client_request_id?: string | null;
          contract_id?: string | null;
          corporation_id: string;
          created_at?: string;
          created_by?: string | null;
          destination?: string | null;
          distance_km?: never;
          id?: string;
          log_date: string;
          notes?: string | null;
          odometer_end: number;
          odometer_start: number;
          purpose?: string | null;
          reimbursement_id?: string | null;
          source?: string;
          start_location?: string | null;
          updated_at?: string;
          vehicle_id: string;
          workspace_id: string;
        };
        Update: {
          business_km?: number;
          client_id?: string | null;
          client_request_id?: string | null;
          contract_id?: string | null;
          corporation_id?: string;
          created_at?: string;
          created_by?: string | null;
          destination?: string | null;
          distance_km?: never;
          id?: string;
          log_date?: string;
          notes?: string | null;
          odometer_end?: number;
          odometer_start?: number;
          purpose?: string | null;
          reimbursement_id?: string | null;
          source?: string;
          start_location?: string | null;
          updated_at?: string;
          vehicle_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'mileage_logs_corporation_id_client_id_fkey';
            columns: ['corporation_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'mileage_logs_corporation_id_contract_id_fkey';
            columns: ['corporation_id', 'contract_id'];
            isOneToOne: false;
            referencedRelation: 'contracts';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'mileage_logs_corporation_id_reimbursement_id_fkey';
            columns: ['corporation_id', 'reimbursement_id'];
            isOneToOne: false;
            referencedRelation: 'mileage_reimbursements';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'mileage_logs_corporation_id_vehicle_id_fkey';
            columns: ['corporation_id', 'vehicle_id'];
            isOneToOne: false;
            referencedRelation: 'vehicles';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'mileage_logs_workspace_id_corporation_id_fkey';
            columns: ['workspace_id', 'corporation_id'];
            isOneToOne: false;
            referencedRelation: 'corporations';
            referencedColumns: ['workspace_id', 'id'];
          },
        ];
      };
      mileage_reimbursements: {
        Row: {
          amount: number;
          client_request_id: string;
          corporation_id: string;
          created_at: string;
          created_by: string | null;
          entry_id: string | null;
          first_km_limit: number;
          id: string;
          km: number;
          km_before_in_year: number;
          period_end: string;
          period_start: string;
          rate_after: number;
          rate_first: number;
          rate_rule_id: string;
          shareholder_id: string;
          vehicle_id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          client_request_id: string;
          corporation_id: string;
          created_at?: string;
          created_by?: string | null;
          entry_id?: string | null;
          first_km_limit: number;
          id?: string;
          km: number;
          km_before_in_year: number;
          period_end: string;
          period_start: string;
          rate_after: number;
          rate_first: number;
          rate_rule_id: string;
          shareholder_id: string;
          vehicle_id: string;
          workspace_id: string;
        };
        Update: {
          amount?: number;
          client_request_id?: string;
          corporation_id?: string;
          created_at?: string;
          created_by?: string | null;
          entry_id?: string | null;
          first_km_limit?: number;
          id?: string;
          km?: number;
          km_before_in_year?: number;
          period_end?: string;
          period_start?: string;
          rate_after?: number;
          rate_first?: number;
          rate_rule_id?: string;
          shareholder_id?: string;
          vehicle_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'mileage_reimbursements_corporation_id_shareholder_id_fkey';
            columns: ['corporation_id', 'shareholder_id'];
            isOneToOne: false;
            referencedRelation: 'shareholders';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'mileage_reimbursements_corporation_id_vehicle_id_fkey';
            columns: ['corporation_id', 'vehicle_id'];
            isOneToOne: false;
            referencedRelation: 'vehicles';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'mileage_reimbursements_workspace_id_corporation_id_fkey';
            columns: ['workspace_id', 'corporation_id'];
            isOneToOne: false;
            referencedRelation: 'corporations';
            referencedColumns: ['workspace_id', 'id'];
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
      number_sequences: {
        Row: {
          corporation_id: string;
          include_year: boolean;
          kind: string;
          next_value: number;
          padding: number;
          prefix: string;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          corporation_id: string;
          include_year?: boolean;
          kind: string;
          next_value?: number;
          padding?: number;
          prefix: string;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          corporation_id?: string;
          include_year?: boolean;
          kind?: string;
          next_value?: number;
          padding?: number;
          prefix?: string;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'number_sequences_workspace_id_corporation_id_fkey';
            columns: ['workspace_id', 'corporation_id'];
            isOneToOne: false;
            referencedRelation: 'corporations';
            referencedColumns: ['workspace_id', 'id'];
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
      other_income: {
        Row: {
          amount: number;
          bank_account_id: string;
          client_request_id: string;
          corporation_id: string;
          created_at: string;
          created_by: string | null;
          description: string;
          entry_id: string | null;
          id: string;
          received_date: string;
          tax_amount: number;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          bank_account_id: string;
          client_request_id: string;
          corporation_id: string;
          created_at?: string;
          created_by?: string | null;
          description: string;
          entry_id?: string | null;
          id?: string;
          received_date: string;
          tax_amount?: number;
          workspace_id: string;
        };
        Update: {
          amount?: number;
          bank_account_id?: string;
          client_request_id?: string;
          corporation_id?: string;
          created_at?: string;
          created_by?: string | null;
          description?: string;
          entry_id?: string | null;
          id?: string;
          received_date?: string;
          tax_amount?: number;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'other_income_corporation_id_bank_account_id_fkey';
            columns: ['corporation_id', 'bank_account_id'];
            isOneToOne: false;
            referencedRelation: 'bank_accounts';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'other_income_workspace_id_corporation_id_fkey';
            columns: ['workspace_id', 'corporation_id'];
            isOneToOne: false;
            referencedRelation: 'corporations';
            referencedColumns: ['workspace_id', 'id'];
          },
        ];
      };
      payment_allocations: {
        Row: {
          allocated_on: string;
          amount: number;
          at_receipt: boolean;
          client_request_id: string;
          corporation_id: string;
          created_at: string;
          created_by: string | null;
          entry_id: string | null;
          id: string;
          invoice_id: string;
          payment_id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          allocated_on: string;
          amount: number;
          at_receipt: boolean;
          client_request_id: string;
          corporation_id: string;
          created_at?: string;
          created_by?: string | null;
          entry_id?: string | null;
          id?: string;
          invoice_id: string;
          payment_id: string;
          workspace_id: string;
        };
        Update: {
          allocated_on?: string;
          amount?: number;
          at_receipt?: boolean;
          client_request_id?: string;
          corporation_id?: string;
          created_at?: string;
          created_by?: string | null;
          entry_id?: string | null;
          id?: string;
          invoice_id?: string;
          payment_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'payment_allocations_corporation_id_invoice_id_fkey';
            columns: ['corporation_id', 'invoice_id'];
            isOneToOne: false;
            referencedRelation: 'invoice_balances';
            referencedColumns: ['corporation_id', 'invoice_id'];
          },
          {
            foreignKeyName: 'payment_allocations_corporation_id_invoice_id_fkey';
            columns: ['corporation_id', 'invoice_id'];
            isOneToOne: false;
            referencedRelation: 'invoice_overview';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'payment_allocations_corporation_id_invoice_id_fkey';
            columns: ['corporation_id', 'invoice_id'];
            isOneToOne: false;
            referencedRelation: 'invoices';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'payment_allocations_corporation_id_payment_id_fkey';
            columns: ['corporation_id', 'payment_id'];
            isOneToOne: false;
            referencedRelation: 'payment_unapplied';
            referencedColumns: ['corporation_id', 'payment_id'];
          },
          {
            foreignKeyName: 'payment_allocations_corporation_id_payment_id_fkey';
            columns: ['corporation_id', 'payment_id'];
            isOneToOne: false;
            referencedRelation: 'payments';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'payment_allocations_workspace_id_corporation_id_fkey';
            columns: ['workspace_id', 'corporation_id'];
            isOneToOne: false;
            referencedRelation: 'corporations';
            referencedColumns: ['workspace_id', 'id'];
          },
        ];
      };
      payments: {
        Row: {
          amount: number;
          bank_account_id: string;
          client_id: string;
          client_request_id: string;
          corporation_id: string;
          created_at: string;
          created_by: string | null;
          entry_id: string | null;
          id: string;
          method: string;
          notes: string | null;
          payment_date: string;
          reference: string | null;
          void_entry_id: string | null;
          void_reason: string | null;
          voided_at: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          bank_account_id: string;
          client_id: string;
          client_request_id: string;
          corporation_id: string;
          created_at?: string;
          created_by?: string | null;
          entry_id?: string | null;
          id?: string;
          method: string;
          notes?: string | null;
          payment_date: string;
          reference?: string | null;
          void_entry_id?: string | null;
          void_reason?: string | null;
          voided_at?: string | null;
          workspace_id: string;
        };
        Update: {
          amount?: number;
          bank_account_id?: string;
          client_id?: string;
          client_request_id?: string;
          corporation_id?: string;
          created_at?: string;
          created_by?: string | null;
          entry_id?: string | null;
          id?: string;
          method?: string;
          notes?: string | null;
          payment_date?: string;
          reference?: string | null;
          void_entry_id?: string | null;
          void_reason?: string | null;
          voided_at?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'payments_corporation_id_bank_account_id_fkey';
            columns: ['corporation_id', 'bank_account_id'];
            isOneToOne: false;
            referencedRelation: 'bank_accounts';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'payments_corporation_id_client_id_fkey';
            columns: ['corporation_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'payments_workspace_id_corporation_id_fkey';
            columns: ['workspace_id', 'corporation_id'];
            isOneToOne: false;
            referencedRelation: 'corporations';
            referencedColumns: ['workspace_id', 'id'];
          },
        ];
      };
      payroll_profiles: {
        Row: {
          annual_salary: number | null;
          corporation_id: string;
          created_at: string;
          created_by: string | null;
          effective_from: string;
          effective_to: string | null;
          ei_eligibility_status: string;
          ei_review_reason: string | null;
          ei_reviewed_at: string | null;
          ei_reviewed_by: string | null;
          employee_id: string;
          hourly_rate: number | null;
          id: string;
          ownership_percentage: number | null;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          annual_salary?: number | null;
          corporation_id: string;
          created_at?: string;
          created_by?: string | null;
          effective_from: string;
          effective_to?: string | null;
          ei_eligibility_status?: string;
          ei_review_reason?: string | null;
          ei_reviewed_at?: string | null;
          ei_reviewed_by?: string | null;
          employee_id: string;
          hourly_rate?: number | null;
          id?: string;
          ownership_percentage?: number | null;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          annual_salary?: number | null;
          corporation_id?: string;
          created_at?: string;
          created_by?: string | null;
          effective_from?: string;
          effective_to?: string | null;
          ei_eligibility_status?: string;
          ei_review_reason?: string | null;
          ei_reviewed_at?: string | null;
          ei_reviewed_by?: string | null;
          employee_id?: string;
          hourly_rate?: number | null;
          id?: string;
          ownership_percentage?: number | null;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'payroll_profiles_corporation_id_employee_id_fkey';
            columns: ['corporation_id', 'employee_id'];
            isOneToOne: false;
            referencedRelation: 'employees';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'payroll_profiles_workspace_id_corporation_id_fkey';
            columns: ['workspace_id', 'corporation_id'];
            isOneToOne: false;
            referencedRelation: 'corporations';
            referencedColumns: ['workspace_id', 'id'];
          },
        ];
      };
      payroll_remittances: {
        Row: {
          bank_account_id: string;
          client_request_id: string;
          corporation_id: string;
          created_at: string;
          created_by: string | null;
          deductions_amount: number;
          employer_amount: number;
          entry_id: string | null;
          id: string;
          payment_date: string;
          reference: string | null;
          window_end: string;
          window_start: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          bank_account_id: string;
          client_request_id: string;
          corporation_id: string;
          created_at?: string;
          created_by?: string | null;
          deductions_amount: number;
          employer_amount: number;
          entry_id?: string | null;
          id?: string;
          payment_date: string;
          reference?: string | null;
          window_end: string;
          window_start: string;
          workspace_id: string;
        };
        Update: {
          bank_account_id?: string;
          client_request_id?: string;
          corporation_id?: string;
          created_at?: string;
          created_by?: string | null;
          deductions_amount?: number;
          employer_amount?: number;
          entry_id?: string | null;
          id?: string;
          payment_date?: string;
          reference?: string | null;
          window_end?: string;
          window_start?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'payroll_remittances_corporation_id_bank_account_id_fkey';
            columns: ['corporation_id', 'bank_account_id'];
            isOneToOne: false;
            referencedRelation: 'bank_accounts';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'payroll_remittances_workspace_id_corporation_id_fkey';
            columns: ['workspace_id', 'corporation_id'];
            isOneToOne: false;
            referencedRelation: 'corporations';
            referencedColumns: ['workspace_id', 'id'];
          },
        ];
      };
      payroll_run_items: {
        Row: {
          calculation_version: string;
          corporation_id: string;
          cpp: number;
          cpp2: number;
          created_at: string;
          ei: number;
          employee_id: string;
          employer_benefits: number;
          employer_cpp: number;
          employer_ei: number;
          federal_tax: number;
          gross_wages: number;
          id: string;
          net_pay: number;
          notes: string | null;
          other_deductions: number;
          payroll_run_id: string;
          provincial_tax: number;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          calculation_version?: string;
          corporation_id: string;
          cpp?: number;
          cpp2?: number;
          created_at?: string;
          ei?: number;
          employee_id: string;
          employer_benefits?: number;
          employer_cpp?: number;
          employer_ei?: number;
          federal_tax?: number;
          gross_wages: number;
          id?: string;
          net_pay: number;
          notes?: string | null;
          other_deductions?: number;
          payroll_run_id: string;
          provincial_tax?: number;
          workspace_id: string;
        };
        Update: {
          calculation_version?: string;
          corporation_id?: string;
          cpp?: number;
          cpp2?: number;
          created_at?: string;
          ei?: number;
          employee_id?: string;
          employer_benefits?: number;
          employer_cpp?: number;
          employer_ei?: number;
          federal_tax?: number;
          gross_wages?: number;
          id?: string;
          net_pay?: number;
          notes?: string | null;
          other_deductions?: number;
          payroll_run_id?: string;
          provincial_tax?: number;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'payroll_run_items_corporation_id_employee_id_fkey';
            columns: ['corporation_id', 'employee_id'];
            isOneToOne: false;
            referencedRelation: 'employees';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'payroll_run_items_corporation_id_payroll_run_id_fkey';
            columns: ['corporation_id', 'payroll_run_id'];
            isOneToOne: false;
            referencedRelation: 'payroll_run_totals';
            referencedColumns: ['corporation_id', 'payroll_run_id'];
          },
          {
            foreignKeyName: 'payroll_run_items_corporation_id_payroll_run_id_fkey';
            columns: ['corporation_id', 'payroll_run_id'];
            isOneToOne: false;
            referencedRelation: 'payroll_runs';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'payroll_run_items_workspace_id_corporation_id_fkey';
            columns: ['workspace_id', 'corporation_id'];
            isOneToOne: false;
            referencedRelation: 'corporations';
            referencedColumns: ['workspace_id', 'id'];
          },
        ];
      };
      payroll_runs: {
        Row: {
          approve_entry_id: string | null;
          approved_at: string | null;
          approved_by: string | null;
          client_request_id: string | null;
          corporation_id: string;
          created_at: string;
          created_by: string | null;
          id: string;
          notes: string | null;
          paid_bank_account_id: string | null;
          paid_on: string | null;
          pay_entry_id: string | null;
          pay_period_end: string;
          pay_period_start: string;
          payment_date: string;
          reverse_approve_entry_id: string | null;
          reverse_pay_entry_id: string | null;
          reverse_reason: string | null;
          reversed_on: string | null;
          reviewed_at: string | null;
          reviewed_by: string | null;
          row_version: number;
          settlement_method: string | null;
          status: string;
          tax_year: number | null;
          updated_at: string;
          updated_by: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          approve_entry_id?: string | null;
          approved_at?: string | null;
          approved_by?: string | null;
          client_request_id?: string | null;
          corporation_id: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          notes?: string | null;
          paid_bank_account_id?: string | null;
          paid_on?: string | null;
          pay_entry_id?: string | null;
          pay_period_end: string;
          pay_period_start: string;
          payment_date: string;
          reverse_approve_entry_id?: string | null;
          reverse_pay_entry_id?: string | null;
          reverse_reason?: string | null;
          reversed_on?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          row_version?: number;
          settlement_method?: string | null;
          status?: string;
          tax_year?: never;
          updated_at?: string;
          updated_by?: string | null;
          workspace_id: string;
        };
        Update: {
          approve_entry_id?: string | null;
          approved_at?: string | null;
          approved_by?: string | null;
          client_request_id?: string | null;
          corporation_id?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          notes?: string | null;
          paid_bank_account_id?: string | null;
          paid_on?: string | null;
          pay_entry_id?: string | null;
          pay_period_end?: string;
          pay_period_start?: string;
          payment_date?: string;
          reverse_approve_entry_id?: string | null;
          reverse_pay_entry_id?: string | null;
          reverse_reason?: string | null;
          reversed_on?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          row_version?: number;
          settlement_method?: string | null;
          status?: string;
          tax_year?: never;
          updated_at?: string;
          updated_by?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'payroll_runs_corporation_id_paid_bank_account_id_fkey';
            columns: ['corporation_id', 'paid_bank_account_id'];
            isOneToOne: false;
            referencedRelation: 'bank_accounts';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'payroll_runs_workspace_id_corporation_id_fkey';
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
      refunds: {
        Row: {
          amount: number;
          bank_account_id: string;
          client_id: string;
          client_request_id: string;
          corporation_id: string;
          created_at: string;
          created_by: string | null;
          credit_note_id: string | null;
          entry_id: string | null;
          id: string;
          method: string;
          notes: string | null;
          payment_id: string | null;
          reference: string | null;
          refund_date: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          bank_account_id: string;
          client_id: string;
          client_request_id: string;
          corporation_id: string;
          created_at?: string;
          created_by?: string | null;
          credit_note_id?: string | null;
          entry_id?: string | null;
          id?: string;
          method: string;
          notes?: string | null;
          payment_id?: string | null;
          reference?: string | null;
          refund_date: string;
          workspace_id: string;
        };
        Update: {
          amount?: number;
          bank_account_id?: string;
          client_id?: string;
          client_request_id?: string;
          corporation_id?: string;
          created_at?: string;
          created_by?: string | null;
          credit_note_id?: string | null;
          entry_id?: string | null;
          id?: string;
          method?: string;
          notes?: string | null;
          payment_id?: string | null;
          reference?: string | null;
          refund_date?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'refunds_corporation_id_bank_account_id_fkey';
            columns: ['corporation_id', 'bank_account_id'];
            isOneToOne: false;
            referencedRelation: 'bank_accounts';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'refunds_corporation_id_client_id_fkey';
            columns: ['corporation_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'refunds_corporation_id_credit_note_id_fkey';
            columns: ['corporation_id', 'credit_note_id'];
            isOneToOne: false;
            referencedRelation: 'credit_note_unapplied';
            referencedColumns: ['corporation_id', 'credit_note_id'];
          },
          {
            foreignKeyName: 'refunds_corporation_id_credit_note_id_fkey';
            columns: ['corporation_id', 'credit_note_id'];
            isOneToOne: false;
            referencedRelation: 'credit_notes';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'refunds_corporation_id_payment_id_fkey';
            columns: ['corporation_id', 'payment_id'];
            isOneToOne: false;
            referencedRelation: 'payment_unapplied';
            referencedColumns: ['corporation_id', 'payment_id'];
          },
          {
            foreignKeyName: 'refunds_corporation_id_payment_id_fkey';
            columns: ['corporation_id', 'payment_id'];
            isOneToOne: false;
            referencedRelation: 'payments';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'refunds_workspace_id_corporation_id_fkey';
            columns: ['workspace_id', 'corporation_id'];
            isOneToOne: false;
            referencedRelation: 'corporations';
            referencedColumns: ['workspace_id', 'id'];
          },
        ];
      };
      shareholder_loan_transactions: {
        Row: {
          action: string;
          amount: number;
          bank_account_id: string;
          client_request_id: string;
          corporation_id: string;
          created_at: string;
          created_by: string | null;
          entry_id: string | null;
          id: string;
          memo: string | null;
          shareholder_id: string;
          transaction_date: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          amount: number;
          bank_account_id: string;
          client_request_id: string;
          corporation_id: string;
          created_at?: string;
          created_by?: string | null;
          entry_id?: string | null;
          id?: string;
          memo?: string | null;
          shareholder_id: string;
          transaction_date: string;
          workspace_id: string;
        };
        Update: {
          action?: string;
          amount?: number;
          bank_account_id?: string;
          client_request_id?: string;
          corporation_id?: string;
          created_at?: string;
          created_by?: string | null;
          entry_id?: string | null;
          id?: string;
          memo?: string | null;
          shareholder_id?: string;
          transaction_date?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'shareholder_loan_transactions_corporation_id_bank_account__fkey';
            columns: ['corporation_id', 'bank_account_id'];
            isOneToOne: false;
            referencedRelation: 'bank_accounts';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'shareholder_loan_transactions_corporation_id_shareholder_i_fkey';
            columns: ['corporation_id', 'shareholder_id'];
            isOneToOne: false;
            referencedRelation: 'shareholders';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'shareholder_loan_transactions_workspace_id_corporation_id_fkey';
            columns: ['workspace_id', 'corporation_id'];
            isOneToOne: false;
            referencedRelation: 'corporations';
            referencedColumns: ['workspace_id', 'id'];
          },
        ];
      };
      shareholders: {
        Row: {
          corporation_id: string;
          created_at: string;
          created_by: string | null;
          id: string;
          ledger_account_id: string | null;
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
          ledger_account_id?: string | null;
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
          ledger_account_id?: string | null;
          name?: string;
          status?: string;
          updated_at?: string;
          updated_by?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'shareholders_ledger_account_fk';
            columns: ['corporation_id', 'ledger_account_id'];
            isOneToOne: false;
            referencedRelation: 'chart_of_accounts';
            referencedColumns: ['corporation_id', 'id'];
          },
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
      subscriptions: {
        Row: {
          billing_interval: string | null;
          cancel_at_period_end: boolean;
          created_at: string;
          current_period_end: string | null;
          id: string;
          past_due_since: string | null;
          plan_key: string | null;
          price_id: string | null;
          stripe_status: string | null;
          stripe_subscription_id: string;
          sync_started_at: string | null;
          sync_token: string | null;
          synced_at: string | null;
          trial_end: string | null;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          billing_interval?: string | null;
          cancel_at_period_end?: boolean;
          created_at?: string;
          current_period_end?: string | null;
          id?: string;
          past_due_since?: string | null;
          plan_key?: string | null;
          price_id?: string | null;
          stripe_status?: string | null;
          stripe_subscription_id: string;
          sync_started_at?: string | null;
          sync_token?: string | null;
          synced_at?: string | null;
          trial_end?: string | null;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          billing_interval?: string | null;
          cancel_at_period_end?: boolean;
          created_at?: string;
          current_period_end?: string | null;
          id?: string;
          past_due_since?: string | null;
          plan_key?: string | null;
          price_id?: string | null;
          stripe_status?: string | null;
          stripe_subscription_id?: string;
          sync_started_at?: string | null;
          sync_token?: string | null;
          synced_at?: string | null;
          trial_end?: string | null;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'subscriptions_workspace_id_fkey';
            columns: ['workspace_id'];
            isOneToOne: false;
            referencedRelation: 'workspaces';
            referencedColumns: ['id'];
          },
        ];
      };
      suppliers: {
        Row: {
          corporation_id: string;
          created_at: string;
          created_by: string | null;
          default_category_id: string | null;
          default_tax_code: string | null;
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
          default_category_id?: string | null;
          default_tax_code?: string | null;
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
          default_category_id?: string | null;
          default_tax_code?: string | null;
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
            foreignKeyName: 'suppliers_default_category_fk';
            columns: ['corporation_id', 'default_category_id'];
            isOneToOne: false;
            referencedRelation: 'expense_categories';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'suppliers_workspace_id_corporation_id_fkey';
            columns: ['workspace_id', 'corporation_id'];
            isOneToOne: false;
            referencedRelation: 'corporations';
            referencedColumns: ['workspace_id', 'id'];
          },
        ];
      };
      tasks: {
        Row: {
          assigned_to: string | null;
          client_id: string | null;
          completed_at: string | null;
          contract_id: string | null;
          corporation_id: string;
          created_at: string;
          created_by: string | null;
          description: string | null;
          due_date: string | null;
          id: string;
          overdue_notified_on: string | null;
          priority: string;
          remind_days_before: number | null;
          reminded_for_date: string | null;
          source: string;
          source_key: string | null;
          status: string;
          task_type: string;
          title: string;
          updated_at: string;
          updated_by: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          assigned_to?: string | null;
          client_id?: string | null;
          completed_at?: string | null;
          contract_id?: string | null;
          corporation_id: string;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          due_date?: string | null;
          id?: string;
          overdue_notified_on?: string | null;
          priority?: string;
          remind_days_before?: number | null;
          reminded_for_date?: string | null;
          source?: string;
          source_key?: string | null;
          status?: string;
          task_type?: string;
          title: string;
          updated_at?: string;
          updated_by?: string | null;
          workspace_id: string;
        };
        Update: {
          assigned_to?: string | null;
          client_id?: string | null;
          completed_at?: string | null;
          contract_id?: string | null;
          corporation_id?: string;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          due_date?: string | null;
          id?: string;
          overdue_notified_on?: string | null;
          priority?: string;
          remind_days_before?: number | null;
          reminded_for_date?: string | null;
          source?: string;
          source_key?: string | null;
          status?: string;
          task_type?: string;
          title?: string;
          updated_at?: string;
          updated_by?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'tasks_corporation_id_assigned_to_fkey';
            columns: ['corporation_id', 'assigned_to'];
            isOneToOne: false;
            referencedRelation: 'corporation_members';
            referencedColumns: ['corporation_id', 'user_id'];
          },
          {
            foreignKeyName: 'tasks_corporation_id_client_id_fkey';
            columns: ['corporation_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'tasks_corporation_id_contract_id_fkey';
            columns: ['corporation_id', 'contract_id'];
            isOneToOne: false;
            referencedRelation: 'contracts';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'tasks_workspace_id_corporation_id_fkey';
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
      vehicles: {
        Row: {
          corporation_id: string;
          created_at: string;
          created_by: string | null;
          id: string;
          lease_date: string | null;
          make: string | null;
          model: string | null;
          model_year: number | null;
          name: string;
          notes: string | null;
          owner_shareholder_id: string | null;
          ownership: string;
          purchase_date: string | null;
          status: string;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          corporation_id: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          lease_date?: string | null;
          make?: string | null;
          model?: string | null;
          model_year?: number | null;
          name: string;
          notes?: string | null;
          owner_shareholder_id?: string | null;
          ownership: string;
          purchase_date?: string | null;
          status?: string;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          corporation_id?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          lease_date?: string | null;
          make?: string | null;
          model?: string | null;
          model_year?: number | null;
          name?: string;
          notes?: string | null;
          owner_shareholder_id?: string | null;
          ownership?: string;
          purchase_date?: string | null;
          status?: string;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'vehicles_corporation_id_owner_shareholder_id_fkey';
            columns: ['corporation_id', 'owner_shareholder_id'];
            isOneToOne: false;
            referencedRelation: 'shareholders';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'vehicles_workspace_id_corporation_id_fkey';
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
      chart_of_accounts: {
        Row: {
          account_type: string;
          allow_manual_posting: boolean;
          code: string;
          corporation_id: string;
          gifi_code: string | null;
          id: string;
          is_active: boolean;
          is_contra: boolean;
          is_system: boolean;
          name: string;
          normal_side: string | null;
          system_key: string | null;
        };
        ComputedFields: never;
        Insert: {
          account_type?: string | null;
          allow_manual_posting?: boolean | null;
          code?: string | null;
          corporation_id?: string | null;
          gifi_code?: string | null;
          id?: string | null;
          is_active?: boolean | null;
          is_contra?: boolean | null;
          is_system?: boolean | null;
          name?: string | null;
          normal_side?: string | null;
          system_key?: string | null;
        };
        Update: {
          account_type?: string | null;
          allow_manual_posting?: boolean | null;
          code?: string | null;
          corporation_id?: string | null;
          gifi_code?: string | null;
          id?: string | null;
          is_active?: boolean | null;
          is_contra?: boolean | null;
          is_system?: boolean | null;
          name?: string | null;
          normal_side?: string | null;
          system_key?: string | null;
        };
        Relationships: [];
      };
      credit_note_unapplied: {
        Row: {
          corporation_id: string;
          credit_note_id: string;
          total: number;
          unapplied: number | null;
        };
        ComputedFields: never;
        Insert: {
          corporation_id?: string | null;
          credit_note_id?: string | null;
          total?: number | null;
          unapplied?: never;
        };
        Update: {
          corporation_id?: string | null;
          credit_note_id?: string | null;
          total?: number | null;
          unapplied?: never;
        };
        Relationships: [];
      };
      expense_balances: {
        Row: {
          corporation_id: string;
          expense_id: string;
          paid_by_type: string;
          status: string;
          total_amount: number;
          unpaid_balance: number | null;
        };
        ComputedFields: never;
        Insert: {
          corporation_id?: string | null;
          expense_id?: string | null;
          paid_by_type?: string | null;
          status?: string | null;
          total_amount?: number | null;
          unpaid_balance?: never;
        };
        Update: {
          corporation_id?: string | null;
          expense_id?: string | null;
          paid_by_type?: string | null;
          status?: string | null;
          total_amount?: number | null;
          unpaid_balance?: never;
        };
        Relationships: [];
      };
      expense_overview: {
        Row: {
          amount_before_tax: string | null;
          business_use_percentage: string | null;
          category_id: string;
          category_name: string;
          charged_shareholder_id: string | null;
          classification: string;
          corporation_id: string;
          created_at: string;
          deductible_percentage: string | null;
          description: string;
          expense_amount: string | null;
          expense_date: string;
          id: string;
          itc_amount: string | null;
          itc_eligible_percentage: string | null;
          notes: string | null;
          paid_by_bank_account_id: string | null;
          paid_by_shareholder_id: string | null;
          paid_by_type: string;
          personal_amount: string | null;
          personal_share_treatment: string;
          receipt_count: number | null;
          review_status: string;
          row_version: number;
          status: string;
          supplier_id: string | null;
          supplier_name: string | null;
          tax_amount: string | null;
          tax_code: string;
          total_amount: string | null;
          unpaid_balance: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: 'expenses_corporation_id_category_id_fkey';
            columns: ['corporation_id', 'category_id'];
            isOneToOne: false;
            referencedRelation: 'expense_categories';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'expenses_corporation_id_charged_shareholder_id_fkey';
            columns: ['corporation_id', 'charged_shareholder_id'];
            isOneToOne: false;
            referencedRelation: 'shareholders';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'expenses_corporation_id_paid_by_bank_account_id_fkey';
            columns: ['corporation_id', 'paid_by_bank_account_id'];
            isOneToOne: false;
            referencedRelation: 'bank_accounts';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'expenses_corporation_id_paid_by_shareholder_id_fkey';
            columns: ['corporation_id', 'paid_by_shareholder_id'];
            isOneToOne: false;
            referencedRelation: 'shareholders';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'expenses_corporation_id_supplier_id_fkey';
            columns: ['corporation_id', 'supplier_id'];
            isOneToOne: false;
            referencedRelation: 'suppliers';
            referencedColumns: ['corporation_id', 'id'];
          },
        ];
      };
      feature_flag_lookup: {
        Row: {
          cpa_validated_on: string | null;
          description: string;
          enabled: boolean;
          key: string;
        };
        ComputedFields: never;
        Insert: {
          cpa_validated_on?: string | null;
          description?: string | null;
          enabled?: boolean | null;
          key?: string | null;
        };
        Update: {
          cpa_validated_on?: string | null;
          description?: string | null;
          enabled?: boolean | null;
          key?: string | null;
        };
        Relationships: [];
      };
      fiscal_period_list: {
        Row: {
          corporation_id: string;
          fiscal_year_id: string;
          id: string;
          lock_events: number | null;
          lock_reason: string | null;
          lock_source: string | null;
          locked_at: string | null;
          period_end: string;
          period_start: string;
          status: string;
          year_end: string;
          year_start: string;
          year_status: string;
        };
        ComputedFields: never;
        Relationships: [];
      };
      gst_hst_period_overview: {
        Row: {
          confirmation_number: string | null;
          corporation_id: string;
          filed_on: string | null;
          filing_due_date: string;
          frequency: string;
          id: string;
          itc_claimed: string | null;
          method: string | null;
          net_tax: string | null;
          notes: string | null;
          payment_status: string | null;
          period_end: string;
          period_start: string;
          quick_estimate: string | null;
          quick_remittance: string | null;
          refunded: string | null;
          remitted: string | null;
          rule_versions: Json | null;
          sales_total: string | null;
          snapshot: Json | null;
          status: string;
          tax_collected: string | null;
        };
        ComputedFields: never;
        Insert: {
          confirmation_number?: string | null;
          corporation_id?: string | null;
          filed_on?: string | null;
          filing_due_date?: string | null;
          frequency?: string | null;
          id?: string | null;
          itc_claimed?: never;
          method?: string | null;
          net_tax?: never;
          notes?: string | null;
          payment_status?: never;
          period_end?: string | null;
          period_start?: string | null;
          quick_estimate?: never;
          quick_remittance?: never;
          refunded?: never;
          remitted?: never;
          rule_versions?: Json | null;
          sales_total?: never;
          snapshot?: Json | null;
          status?: string | null;
          tax_collected?: never;
        };
        Update: {
          confirmation_number?: string | null;
          corporation_id?: string | null;
          filed_on?: string | null;
          filing_due_date?: string | null;
          frequency?: string | null;
          id?: string | null;
          itc_claimed?: never;
          method?: string | null;
          net_tax?: never;
          notes?: string | null;
          payment_status?: never;
          period_end?: string | null;
          period_start?: string | null;
          quick_estimate?: never;
          quick_remittance?: never;
          refunded?: never;
          remitted?: never;
          rule_versions?: Json | null;
          sales_total?: never;
          snapshot?: Json | null;
          status?: string | null;
          tax_collected?: never;
        };
        Relationships: [];
      };
      gst_hst_rule_lookup: {
        Row: {
          effective_from: string;
          effective_to: string | null;
          id: string;
          notes: string | null;
          rule_type: string;
          source_url: string;
          value: string | null;
          verification_status: string;
          verified_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          effective_from?: string | null;
          effective_to?: string | null;
          id?: string | null;
          notes?: string | null;
          rule_type?: string | null;
          source_url?: string | null;
          value?: never;
          verification_status?: string | null;
          verified_at?: string | null;
        };
        Update: {
          effective_from?: string | null;
          effective_to?: string | null;
          id?: string | null;
          notes?: string | null;
          rule_type?: string | null;
          source_url?: string | null;
          value?: never;
          verification_status?: string | null;
          verified_at?: string | null;
        };
        Relationships: [];
      };
      invoice_balances: {
        Row: {
          balance: number | null;
          corporation_id: string;
          credited: number | null;
          derived_status: string | null;
          invoice_id: string;
          paid: number | null;
          status: string;
          total: number;
          written_off: number | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      invoice_overview: {
        Row: {
          balance: string | null;
          client_id: string;
          client_name: string;
          contract_id: string | null;
          corporation_id: string;
          created_at: string;
          credited: string | null;
          derived_status: string | null;
          due_date: string;
          id: string;
          invoice_number: string | null;
          issue_date: string;
          issued_at: string | null;
          notes: string | null;
          paid: string | null;
          payment_terms_days: number;
          place_of_supply_province: string | null;
          row_version: number;
          sent_at: string | null;
          service_period_end: string | null;
          service_period_start: string | null;
          status: string;
          subtotal: string | null;
          tax_total: string | null;
          total: string | null;
          updated_at: string;
          void_reason: string | null;
          voided_at: string | null;
          written_off: string | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: 'invoices_corporation_id_client_id_fkey';
            columns: ['corporation_id', 'client_id'];
            isOneToOne: false;
            referencedRelation: 'clients';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'invoices_corporation_id_contract_id_fkey';
            columns: ['corporation_id', 'contract_id'];
            isOneToOne: false;
            referencedRelation: 'contracts';
            referencedColumns: ['corporation_id', 'id'];
          },
        ];
      };
      live_payment_allocations: {
        Row: {
          allocated_on: string;
          amount: number;
          at_receipt: boolean;
          client_request_id: string;
          corporation_id: string;
          created_at: string;
          created_by: string | null;
          entry_id: string | null;
          id: string;
          invoice_id: string;
          payment_id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: 'payment_allocations_corporation_id_invoice_id_fkey';
            columns: ['corporation_id', 'invoice_id'];
            isOneToOne: false;
            referencedRelation: 'invoice_balances';
            referencedColumns: ['corporation_id', 'invoice_id'];
          },
          {
            foreignKeyName: 'payment_allocations_corporation_id_invoice_id_fkey';
            columns: ['corporation_id', 'invoice_id'];
            isOneToOne: false;
            referencedRelation: 'invoice_overview';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'payment_allocations_corporation_id_invoice_id_fkey';
            columns: ['corporation_id', 'invoice_id'];
            isOneToOne: false;
            referencedRelation: 'invoices';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'payment_allocations_corporation_id_payment_id_fkey';
            columns: ['corporation_id', 'payment_id'];
            isOneToOne: false;
            referencedRelation: 'payment_unapplied';
            referencedColumns: ['corporation_id', 'payment_id'];
          },
          {
            foreignKeyName: 'payment_allocations_corporation_id_payment_id_fkey';
            columns: ['corporation_id', 'payment_id'];
            isOneToOne: false;
            referencedRelation: 'payments';
            referencedColumns: ['corporation_id', 'id'];
          },
          {
            foreignKeyName: 'payment_allocations_workspace_id_corporation_id_fkey';
            columns: ['workspace_id', 'corporation_id'];
            isOneToOne: false;
            referencedRelation: 'corporations';
            referencedColumns: ['workspace_id', 'id'];
          },
        ];
      };
      mileage_annual: {
        Row: {
          business_km: string | null;
          business_use_percent: string | null;
          corporation_id: string;
          personal_km: string | null;
          total_km: string | null;
          vehicle_id: string;
          year: number | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: 'mileage_logs_corporation_id_vehicle_id_fkey';
            columns: ['corporation_id', 'vehicle_id'];
            isOneToOne: false;
            referencedRelation: 'vehicles';
            referencedColumns: ['corporation_id', 'id'];
          },
        ];
      };
      payment_unapplied: {
        Row: {
          amount: number;
          corporation_id: string;
          payment_id: string;
          unapplied: number | null;
        };
        ComputedFields: never;
        Insert: {
          amount?: number | null;
          corporation_id?: string | null;
          payment_id?: string | null;
          unapplied?: never;
        };
        Update: {
          amount?: number | null;
          corporation_id?: string | null;
          payment_id?: string | null;
          unapplied?: never;
        };
        Relationships: [];
      };
      payroll_reference_lookup: {
        Row: {
          id: string;
          kind: string;
          notes: string | null;
          source_url: string;
          tax_year: number;
          value: string | null;
          verification_status: string;
          verified_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          id?: string | null;
          kind?: string | null;
          notes?: string | null;
          source_url?: string | null;
          tax_year?: number | null;
          value?: never;
          verification_status?: string | null;
          verified_at?: string | null;
        };
        Update: {
          id?: string | null;
          kind?: string | null;
          notes?: string | null;
          source_url?: string | null;
          tax_year?: number | null;
          value?: never;
          verification_status?: string | null;
          verified_at?: string | null;
        };
        Relationships: [];
      };
      payroll_run_totals: {
        Row: {
          corporation_id: string;
          item_count: number | null;
          payroll_run_id: string;
          remittable_deductions: string | null;
          remittable_employer: string | null;
          total_deductions: string | null;
          total_employer_cost: string | null;
          total_gross: string | null;
          total_net: string | null;
          total_payroll_cost: string | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      payroll_ytd: {
        Row: {
          corporation_id: string;
          cpp: string | null;
          cpp2: string | null;
          ei: string | null;
          employee_id: string;
          employer_benefits: string | null;
          employer_cpp: string | null;
          employer_ei: string | null;
          federal_tax: string | null;
          full_name: string;
          gross_wages: string | null;
          net_pay: string | null;
          other_deductions: string | null;
          provincial_tax: string | null;
          runs: number | null;
          tax_year: number | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: 'payroll_run_items_corporation_id_employee_id_fkey';
            columns: ['corporation_id', 'employee_id'];
            isOneToOne: false;
            referencedRelation: 'employees';
            referencedColumns: ['corporation_id', 'id'];
          },
        ];
      };
      period_lock_history: {
        Row: {
          action: string;
          actor_user_id: string;
          corporation_id: string;
          fiscal_period_id: string;
          id: string;
          occurred_at: string;
          period_end: string;
          period_start: string;
          reason: string | null;
          source: string;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: 'period_lock_events_corporation_id_fiscal_period_id_fkey';
            columns: ['corporation_id', 'fiscal_period_id'];
            isOneToOne: false;
            referencedRelation: 'fiscal_period_list';
            referencedColumns: ['corporation_id', 'id'];
          },
        ];
      };
      quick_method_column_lookup: {
        Row: {
          effective_from: string;
          effective_to: string | null;
          id: string;
          jurisdiction: string;
          notes: string | null;
          rate_column: number;
          source_url: string;
          verification_status: string;
          verified_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          effective_from?: string | null;
          effective_to?: string | null;
          id?: string | null;
          jurisdiction?: string | null;
          notes?: string | null;
          rate_column?: number | null;
          source_url?: string | null;
          verification_status?: string | null;
          verified_at?: string | null;
        };
        Update: {
          effective_from?: string | null;
          effective_to?: string | null;
          id?: string | null;
          jurisdiction?: string | null;
          notes?: string | null;
          rate_column?: number | null;
          source_url?: string | null;
          verification_status?: string | null;
          verified_at?: string | null;
        };
        Relationships: [];
      };
      quick_method_rate_lookup: {
        Row: {
          applicable_rate: string | null;
          effective_from: string;
          effective_to: string | null;
          id: string;
          notes: string | null;
          rate_column: number;
          remittance_percent: string | null;
          source_url: string;
          supply_group: string;
          verification_status: string;
          verified_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          applicable_rate?: never;
          effective_from?: string | null;
          effective_to?: string | null;
          id?: string | null;
          notes?: string | null;
          rate_column?: number | null;
          remittance_percent?: never;
          source_url?: string | null;
          supply_group?: string | null;
          verification_status?: string | null;
          verified_at?: string | null;
        };
        Update: {
          applicable_rate?: never;
          effective_from?: string | null;
          effective_to?: string | null;
          id?: string | null;
          notes?: string | null;
          rate_column?: number | null;
          remittance_percent?: never;
          source_url?: string | null;
          supply_group?: string | null;
          verification_status?: string | null;
          verified_at?: string | null;
        };
        Relationships: [];
      };
      record_balances: {
        Row: {
          balance_debit_positive: string | null;
          corporation_id: string | null;
          kind: string | null;
          name: string | null;
          record_id: string | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      remittance_due_rule_lookup: {
        Row: {
          due_day: number;
          effective_from: string;
          effective_to: string | null;
          from_day: number;
          id: string;
          month_offset: number;
          notes: string | null;
          remitter_type: string;
          source_url: string;
          to_day: number;
          verification_status: string;
          verified_at: string | null;
          window_kind: string;
        };
        ComputedFields: never;
        Insert: {
          due_day?: number | null;
          effective_from?: string | null;
          effective_to?: string | null;
          from_day?: number | null;
          id?: string | null;
          month_offset?: number | null;
          notes?: string | null;
          remitter_type?: string | null;
          source_url?: string | null;
          to_day?: number | null;
          verification_status?: string | null;
          verified_at?: string | null;
          window_kind?: string | null;
        };
        Update: {
          due_day?: number | null;
          effective_from?: string | null;
          effective_to?: string | null;
          from_day?: number | null;
          id?: string | null;
          month_offset?: number | null;
          notes?: string | null;
          remitter_type?: string | null;
          source_url?: string | null;
          to_day?: number | null;
          verification_status?: string | null;
          verified_at?: string | null;
          window_kind?: string | null;
        };
        Relationships: [];
      };
      shareholder_loan_statement: {
        Row: {
          balance_owed_to_shareholder: number | null;
          corporation_id: string;
          credit: number;
          debit: number;
          description: string | null;
          entry_date: string;
          entry_id: string;
          line_no: number;
          memo: string | null;
          posted_at: string;
          shareholder_id: string | null;
          source_event: string;
          source_id: string;
          source_type: string;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: 'journal_lines_shareholder_fk';
            columns: ['corporation_id', 'shareholder_id'];
            isOneToOne: false;
            referencedRelation: 'shareholders';
            referencedColumns: ['corporation_id', 'id'];
          },
        ];
      };
      tax_rate_lookup: {
        Row: {
          effective_from: string | null;
          effective_to: string | null;
          notes: string | null;
          rule: string | null;
          scope: string | null;
          source_url: string | null;
          value: number | null;
          verification_status: string | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      vehicle_rates: {
        Row: {
          effective_from: string;
          effective_to: string | null;
          first_km_limit: number;
          id: string;
          notes: string | null;
          rate_after: string | null;
          rate_first: string | null;
          region: string;
          source_url: string;
          verification_status: string;
        };
        ComputedFields: never;
        Insert: {
          effective_from?: string | null;
          effective_to?: string | null;
          first_km_limit?: number | null;
          id?: string | null;
          notes?: string | null;
          rate_after?: never;
          rate_first?: never;
          region?: string | null;
          source_url?: string | null;
          verification_status?: string | null;
        };
        Update: {
          effective_from?: string | null;
          effective_to?: string | null;
          first_km_limit?: number | null;
          id?: string | null;
          notes?: string | null;
          rate_after?: never;
          rate_first?: never;
          region?: string | null;
          source_url?: string | null;
          verification_status?: string | null;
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
      cancel_workspace_deletion: { Args: { p_workspace_id: string }; Returns: undefined };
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
      request_workspace_deletion: {
        Args: { p_confirm_name: string; p_export_acknowledged: boolean; p_workspace_id: string };
        Returns: Json;
      };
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
      set_numbering_format: {
        Args: {
          p_corporation_id: string;
          p_include_year: boolean;
          p_kind: string;
          p_padding: number;
          p_prefix: string;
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
      workspace_deletion_status: { Args: { p_workspace_id: string }; Returns: Json };
      workspace_support_access: {
        Args: { p_workspace_id: string };
        Returns: {
          approved_at: string;
          expires_at: string;
          id: string;
          reason: string;
          requested_at: string;
          revoked_at: string;
          scope: string;
          state: string;
        }[];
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
      admin_job_runs: {
        Args: { p_limit: number; p_staff_user_id: string };
        Returns: {
          affected: number;
          error: string;
          finished_at: string;
          id: number;
          job_name: string;
          ok: boolean;
          started_at: string;
        }[];
      };
      admin_tenants: {
        Args: { p_limit: number; p_offset: number; p_staff_user_id: string };
        Returns: {
          corporations: number;
          created_at: string;
          members: number;
          mode: string;
          name: string;
          plan_key: string;
          status: string;
          workspace_id: string;
        }[];
      };
      advance_contract_recurrence: {
        Args: {
          p_actor_user_id: string;
          p_contract_id: string;
          p_corporation_id: string;
          p_expected_next: string;
          p_new_next: string;
        };
        Returns: undefined;
      };
      advisory_facts: {
        Args: { p_actor_user_id: string; p_asof: string; p_corporation_id: string };
        Returns: Json;
      };
      allocate_payment: {
        Args: {
          p_actor_user_id: string;
          p_allocated_on: string;
          p_amount: number;
          p_client_request_id: string;
          p_corporation_id: string;
          p_invoice_id: string;
          p_lines: Json;
          p_payment_id: string;
        };
        Returns: string;
      };
      apply_credit_note: {
        Args: {
          p_actor_user_id: string;
          p_amount: number;
          p_applied_on: string;
          p_client_request_id: string;
          p_corporation_id: string;
          p_credit_note_id: string;
          p_invoice_id: string;
          p_lines: Json;
        };
        Returns: string;
      };
      approve_payroll_run: {
        Args: {
          p_actor_user_id: string;
          p_corporation_id: string;
          p_expected_row_version: number;
          p_lines: Json;
          p_run_id: string;
        };
        Returns: string;
      };
      attach_expense_receipt: {
        Args: {
          p_actor_user_id: string;
          p_attach: boolean;
          p_corporation_id: string;
          p_document_id: string;
          p_expense_id: string;
        };
        Returns: undefined;
      };
      bulk_categorize_expenses: {
        Args: {
          p_actor_user_id: string;
          p_category_id: string;
          p_corporation_id: string;
          p_expense_ids: string[];
        };
        Returns: Json;
      };
      cancel_dividend: {
        Args: {
          p_actor_user_id: string;
          p_corporation_id: string;
          p_date: string;
          p_dividend_id: string;
          p_reason: string;
        };
        Returns: undefined;
      };
      claim_subscription_sync: {
        Args: { p_stripe_subscription_id: string; p_workspace_id: string };
        Returns: string;
      };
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
      complete_subscription_sync: {
        Args: {
          p_billing_interval: string;
          p_cancel_at_period_end: boolean;
          p_current_period_end: string;
          p_event_id: string;
          p_event_type: string;
          p_plan_key: string;
          p_price_id: string;
          p_stripe_status: string;
          p_stripe_subscription_id: string;
          p_token: string;
          p_trial_end: string;
        };
        Returns: string;
      };
      create_account: {
        Args: {
          p_account_type: string;
          p_actor_user_id: string;
          p_code: string;
          p_corporation_id: string;
          p_gifi_code?: string;
          p_name: string;
        };
        Returns: string;
      };
      declare_dividend: {
        Args: { p_actor_user_id: string; p_corporation_id: string; p_lines: Json; p_payload: Json };
        Returns: string;
      };
      delete_expense_draft: {
        Args: { p_actor_user_id: string; p_corporation_id: string; p_expense_id: string };
        Returns: undefined;
      };
      delete_invoice_draft: {
        Args: { p_actor_user_id: string; p_corporation_id: string; p_invoice_id: string };
        Returns: undefined;
      };
      delete_mileage_log: {
        Args: { p_actor_user_id: string; p_corporation_id: string; p_log_id: string };
        Returns: undefined;
      };
      delete_payroll_run_draft: {
        Args: { p_actor_user_id: string; p_corporation_id: string; p_run_id: string };
        Returns: undefined;
      };
      erase_workspace: { Args: { p_workspace_id: string }; Returns: Json };
      export_manifest: {
        Args: { p_actor_user_id: string; p_corporation_id: string };
        Returns: Json;
      };
      export_rows: {
        Args: {
          p_actor_user_id: string;
          p_corporation_id: string;
          p_limit: number;
          p_offset: number;
          p_table: string;
        };
        Returns: Json;
      };
      file_gst_hst_period: {
        Args: {
          p_actor_user_id: string;
          p_client_request_id: string;
          p_confirmation: string;
          p_corporation_id: string;
          p_expected: Json;
          p_filed_on: string;
          p_lines: Json;
          p_method: string;
          p_period_id: string;
          p_quick_estimate: number;
          p_quick_remittance: number;
          p_rule_versions: Json;
          p_sales_total: number;
          p_snapshot: Json;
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
      generate_gst_hst_periods: {
        Args: { p_actor_user_id: string; p_corporation_id: string; p_through: string };
        Returns: number;
      };
      get_stripe_customer: { Args: { p_workspace_id: string }; Returns: string };
      gst_hst_period_lines: {
        Args: {
          p_actor_user_id: string;
          p_corporation_id: string;
          p_kind: string;
          p_limit?: number;
          p_period_id: string;
        };
        Returns: Json;
      };
      gst_hst_threshold_data: {
        Args: { p_actor_user_id: string; p_asof: string; p_corporation_id: string };
        Returns: Json;
      };
      gst_hst_worksheet_data: {
        Args: { p_actor_user_id: string; p_corporation_id: string; p_period_id: string };
        Returns: Json;
      };
      idempotency_begin: {
        Args: { p_key: string; p_request_hash: string; p_user_id: string };
        Returns: Json;
      };
      idempotency_finish: {
        Args: {
          p_key: string;
          p_response_body: Json;
          p_response_status: number;
          p_user_id: string;
        };
        Returns: undefined;
      };
      import_clients: {
        Args: {
          p_actor_user_id: string;
          p_corporation_id: string;
          p_file_name: string;
          p_rows: Json;
        };
        Returns: Json;
      };
      issue_credit_note: {
        Args: {
          p_actor_user_id: string;
          p_corporation_id: string;
          p_credit_note_id: string;
          p_expected_row_version?: number;
          p_lines: Json;
        };
        Returns: string;
      };
      issue_invoice: {
        Args: {
          p_actor_user_id: string;
          p_corporation_id: string;
          p_expected_row_version?: number;
          p_invoice_id: string;
          p_lines: Json;
        };
        Returns: string;
      };
      lapse_overdue_subscriptions: { Args: { p_grace?: string }; Returns: number };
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
      log_report_export: {
        Args: {
          p_actor_user_id: string;
          p_corporation_id: string;
          p_format: string;
          p_from: string;
          p_report: string;
          p_to: string;
        };
        Returns: undefined;
      };
      mark_invoice_sent: {
        Args: { p_actor_user_id: string; p_corporation_id: string; p_invoice_id: string };
        Returns: undefined;
      };
      mark_workspace_storage_purged: { Args: { p_workspace_id: string }; Returns: undefined };
      pay_expense: {
        Args: {
          p_actor_user_id: string;
          p_amount: number;
          p_bank_account_id: string;
          p_client_request_id: string;
          p_corporation_id: string;
          p_expense_id: string;
          p_lines: Json;
          p_payment_date: string;
          p_reference: string;
        };
        Returns: string;
      };
      pay_payroll_run: {
        Args: {
          p_actor_user_id: string;
          p_bank_account_id: string;
          p_corporation_id: string;
          p_lines: Json;
          p_method: string;
          p_paid_on: string;
          p_run_id: string;
        };
        Returns: string;
      };
      post_adjustment: {
        Args: {
          p_actor_user_id: string;
          p_corporation_id: string;
          p_date: string;
          p_description: string;
          p_lines: Json;
          p_request_id: string;
        };
        Returns: string;
      };
      post_expense: {
        Args: {
          p_actor_user_id: string;
          p_corporation_id: string;
          p_expected_row_version?: number;
          p_expense_id: string;
          p_lines: Json;
        };
        Returns: string;
      };
      post_opening_balances: {
        Args: {
          p_actor_user_id: string;
          p_corporation_id: string;
          p_lines: Json;
          p_set_id: string;
        };
        Returns: string;
      };
      rate_limit_hit: {
        Args: { p_key: string; p_limit: number; p_window_seconds: number };
        Returns: boolean;
      };
      record_bank_transfer: {
        Args: {
          p_actor_user_id: string;
          p_amount: number;
          p_client_request_id: string;
          p_corporation_id: string;
          p_date: string;
          p_from: string;
          p_lines: Json;
          p_memo: string;
          p_to: string;
        };
        Returns: string;
      };
      record_gst_hst_payment: {
        Args: {
          p_actor_user_id: string;
          p_amount: number;
          p_bank_account_id: string;
          p_client_request_id: string;
          p_corporation_id: string;
          p_kind: string;
          p_lines: Json;
          p_payment_date: string;
          p_period_id: string;
          p_reference: string;
        };
        Returns: string;
      };
      record_other_income: {
        Args: { p_actor_user_id: string; p_corporation_id: string; p_lines: Json; p_payload: Json };
        Returns: string;
      };
      record_payment: {
        Args: { p_actor_user_id: string; p_corporation_id: string; p_lines: Json; p_payload: Json };
        Returns: string;
      };
      record_payroll_remittance: {
        Args: { p_actor_user_id: string; p_corporation_id: string; p_lines: Json; p_payload: Json };
        Returns: string;
      };
      refund_unapplied: {
        Args: { p_actor_user_id: string; p_corporation_id: string; p_lines: Json; p_payload: Json };
        Returns: string;
      };
      register_device: {
        Args: {
          p_actor_user_id: string;
          p_app_version?: string;
          p_device_name?: string;
          p_platform: string;
          p_token: string;
        };
        Returns: string;
      };
      reimburse_mileage: {
        Args: {
          p_actor_user_id: string;
          p_amount: number;
          p_client_request_id: string;
          p_corporation_id: string;
          p_km: number;
          p_km_before: number;
          p_lines: Json;
          p_period_end: string;
          p_period_start: string;
          p_rate_rule_id: string;
          p_vehicle_id: string;
        };
        Returns: string;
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
      report_balances: {
        Args: { p_actor_user_id: string; p_corporation_id: string; p_from: string; p_to: string };
        Returns: Json;
      };
      report_general_ledger: {
        Args: {
          p_account_id: string;
          p_actor_user_id: string;
          p_corporation_id: string;
          p_from: string;
          p_to: string;
        };
        Returns: Json;
      };
      report_monthly_pl: {
        Args: { p_actor_user_id: string; p_corporation_id: string; p_from: string; p_to: string };
        Returns: Json;
      };
      reverse_payroll_run: {
        Args: {
          p_actor_user_id: string;
          p_corporation_id: string;
          p_reason: string;
          p_reverse_date: string;
          p_run_id: string;
        };
        Returns: undefined;
      };
      revert_import: {
        Args: { p_actor_user_id: string; p_batch_id: string; p_corporation_id: string };
        Returns: Json;
      };
      review_employee_ei: {
        Args: {
          p_actor_user_id: string;
          p_corporation_id: string;
          p_employee_id: string;
          p_reason: string;
          p_status: string;
        };
        Returns: undefined;
      };
      review_expense: {
        Args: {
          p_actor_user_id: string;
          p_corporation_id: string;
          p_expense_id: string;
          p_review_status: string;
        };
        Returns: undefined;
      };
      review_payroll_run: {
        Args: { p_actor_user_id: string; p_corporation_id: string; p_run_id: string };
        Returns: undefined;
      };
      review_write_off: {
        Args: { p_actor_user_id: string; p_corporation_id: string; p_write_off_id: string };
        Returns: undefined;
      };
      revoke_device: { Args: { p_actor_user_id: string; p_device_id: string }; Returns: undefined };
      run_workspace_deletions: { Args: Record<PropertyKey, never>; Returns: Json };
      save_credit_note_draft: {
        Args: {
          p_actor_user_id: string;
          p_corporation_id: string;
          p_credit_note_id: string;
          p_payload: Json;
        };
        Returns: string;
      };
      save_employee: {
        Args: {
          p_actor_user_id: string;
          p_corporation_id: string;
          p_employee_id: string;
          p_payload: Json;
        };
        Returns: string;
      };
      save_expense_category: {
        Args: {
          p_actor_user_id: string;
          p_category_id: string;
          p_corporation_id: string;
          p_default_classification: string;
          p_group_name: string;
          p_is_meal: boolean;
          p_ledger_account_id: string;
          p_name: string;
          p_status: string;
        };
        Returns: string;
      };
      save_expense_draft: {
        Args: {
          p_actor_user_id: string;
          p_corporation_id: string;
          p_expense_id: string;
          p_payload: Json;
        };
        Returns: string;
      };
      save_invoice_draft: {
        Args: {
          p_actor_user_id: string;
          p_corporation_id: string;
          p_invoice_id: string;
          p_payload: Json;
        };
        Returns: string;
      };
      save_mileage_log: {
        Args: {
          p_actor_user_id: string;
          p_corporation_id: string;
          p_log_id: string;
          p_payload: Json;
        };
        Returns: string;
      };
      save_payroll_profile: {
        Args: {
          p_actor_user_id: string;
          p_corporation_id: string;
          p_employee_id: string;
          p_payload: Json;
        };
        Returns: string;
      };
      save_payroll_run: {
        Args: {
          p_actor_user_id: string;
          p_corporation_id: string;
          p_payload: Json;
          p_run_id: string;
        };
        Returns: string;
      };
      save_stripe_customer: {
        Args: { p_stripe_customer_id: string; p_workspace_id: string };
        Returns: string;
      };
      save_vehicle: {
        Args: {
          p_actor_user_id: string;
          p_corporation_id: string;
          p_payload: Json;
          p_vehicle_id: string;
        };
        Returns: string;
      };
      settle_dividend: {
        Args: {
          p_actor_user_id: string;
          p_bank_account_id: string;
          p_corporation_id: string;
          p_dividend_id: string;
          p_lines: Json;
          p_method: string;
          p_paid_on: string;
          p_reference: string;
        };
        Returns: string;
      };
      shareholder_loan_action: {
        Args: {
          p_action: string;
          p_actor_user_id: string;
          p_amount: number;
          p_bank_account_id: string;
          p_client_request_id: string;
          p_corporation_id: string;
          p_date: string;
          p_lines: Json;
          p_memo: string;
          p_shareholder_id: string;
        };
        Returns: string;
      };
      staff_identity: { Args: { p_user_id: string }; Returns: string };
      staff_request_support_access: {
        Args: {
          p_reason: string;
          p_scope: string;
          p_staff_user_id: string;
          p_workspace_id: string;
        };
        Returns: string;
      };
      stripe_customer_workspace: { Args: { p_stripe_customer_id: string }; Returns: string };
      stripe_event_processed: { Args: { p_event_id: string }; Returns: boolean };
      support_workspace_summary: {
        Args: { p_staff_user_id: string; p_workspace_id: string };
        Returns: Json;
      };
      sync_deletions: {
        Args: {
          p_actor_user_id: string;
          p_corporation_id: string;
          p_limit?: number;
          p_since: string;
        };
        Returns: Json;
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
      update_account: {
        Args: {
          p_account_id: string;
          p_actor_user_id: string;
          p_corporation_id: string;
          p_gifi_code?: string;
          p_is_active: boolean;
          p_name: string;
        };
        Returns: undefined;
      };
      update_dividend_records: {
        Args: {
          p_actor_user_id: string;
          p_corporation_id: string;
          p_dividend_id: string;
          p_payload: Json;
        };
        Returns: undefined;
      };
      void_expense: {
        Args: {
          p_actor_user_id: string;
          p_corporation_id: string;
          p_expense_id: string;
          p_reason: string;
          p_void_date: string;
        };
        Returns: string;
      };
      void_invoice: {
        Args: {
          p_actor_user_id: string;
          p_corporation_id: string;
          p_invoice_id: string;
          p_reason: string;
          p_void_date: string;
        };
        Returns: string;
      };
      void_payment: {
        Args: {
          p_actor_user_id: string;
          p_corporation_id: string;
          p_payment_id: string;
          p_reason: string;
          p_void_date: string;
        };
        Returns: string;
      };
      workspace_billing_usage: { Args: { p_workspace_id: string }; Returns: Json };
      workspace_erasure_due: { Args: Record<PropertyKey, never>; Returns: Json };
      workspace_storage_paths: {
        Args: { p_after: string; p_limit: number; p_workspace_id: string };
        Returns: Json;
      };
      workspace_subscription_ids: { Args: { p_workspace_id: string }; Returns: Json };
      write_off_invoice: {
        Args: {
          p_actor_user_id: string;
          p_amount: number;
          p_client_request_id: string;
          p_corporation_id: string;
          p_date: string;
          p_invoice_id: string;
          p_lines: Json;
          p_reason: string;
        };
        Returns: string;
      };
      year_end_checklist: {
        Args: { p_actor_user_id: string; p_corporation_id: string; p_fiscal_year_id: string };
        Returns: Json;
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
