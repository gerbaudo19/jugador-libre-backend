export type UserRole = 'player' | 'scout' | 'admin' | 'staff' | 'advertiser' | 'curator';

export interface User {
  id: string;
  email: string;
  password_hash: string;
  role: UserRole;
  token_version?: number;
  first_name?: string | null;
  last_name?: string | null;
  organization_name?: string | null;
  avatar_url?: string | null;
  is_active: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface SafeUser {
  id: string;
  email: string;
  role: UserRole;
  token_version?: number;
  first_name?: string | null;
  last_name?: string | null;
  organization_name?: string | null;
  avatar_url?: string | null;
  is_active: boolean;
  created_at: Date;
}

export interface PasswordResetToken {
  id: string;
  user_id: string;
  token: string;
  expires_at: Date;
  used_at?: Date | null;
  created_at: Date;
}

export interface AuthResponse {
  token: string;
  user: SafeUser;
  redirectTo: string;
}

export interface RegisterDTO {
  role: 'player' | 'scout' | 'staff' | 'advertiser';
  email: string;
  password: string;
  firstName?: string;
  lastName?: string;
  organizationName?: string;
}

export interface LoginDTO {
  email: string;
  password: string;
}

export interface ForgotPasswordDTO {
  email: string;
}

export interface ResetPasswordDTO {
  token: string;
  password: string;
}
