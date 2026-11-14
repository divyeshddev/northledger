export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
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
      corporations: {
        Row: {
          business_number: string | null;
          created_at: string;
          created_by: string | null;
          fiscal_year_end_day: number;
          fiscal_year_end_month: number;
          functional_currency: string;
          id: string;
          incorporation_date: string | null;
          legal_name: string;
          operating_name: string | null;
          province: string;
          settings: NonNullable<Json>;
          status: string;
          timezone: string;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          business_number?: string | null;
          created_at?: string;
          created_by?: string | null;
          fiscal_year_end_day: number;
          fiscal_year_end_month: number;
          functional_currency?: string;
          id?: string;
          incorporation_date?: string | null;
          legal_name: string;
          operating_name?: string | null;
          province?: string;
          settings?: NonNullable<Json>;
          status?: string;
          timezone?: string;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          business_number?: string | null;
          created_at?: string;
          created_by?: string | null;
          fiscal_year_end_day?: number;
          fiscal_year_end_month?: number;
          functional_currency?: string;
          id?: string;
          incorporation_date?: string | null;
          legal_name?: string;
          operating_name?: string | null;
          province?: string;
          settings?: NonNullable<Json>;
          status?: string;
          timezone?: string;
          updated_at?: string;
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
          document_type: string;
          file_name: string;
          file_size: number;
          id: string;
          is_sensitive: boolean;
          sha256: string | null;
          status: string;
          storage_path: string;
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
          document_type?: string;
          file_name: string;
          file_size: number;
          id?: string;
          is_sensitive?: boolean;
          sha256?: string | null;
          status?: string;
          storage_path: string;
          updated_at?: string;
          uploaded_by?: string | null;
          workspace_id: string;
        };
        Update: {
          client_request_id?: string | null;
          content_type?: string;
          corporation_id?: string;
          created_at?: string;
          document_type?: string;
          file_name?: string;
          file_size?: number;
          id?: string;
          is_sensitive?: boolean;
          sha256?: string | null;
          status?: string;
          storage_path?: string;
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
      set_member_scope: {
        Args: {
          p_corporation_ids?: string[];
          p_corporation_scope: string;
          p_user_id: string;
          p_workspace_id: string;
        };
        Returns: undefined;
      };
      transfer_ownership: {
        Args: { p_to_user_id: string; p_workspace_id: string };
        Returns: undefined;
      };
      update_corporation_settings: {
        Args: { p_corporation_id: string; p_patch: Json };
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
