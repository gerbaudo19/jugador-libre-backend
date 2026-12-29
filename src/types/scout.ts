export type ScoutType = 'club' | 'agente' | 'academia' | 'independiente';

export interface ScoutProfile {
  id: string;
  user_id: string;
  organization_name: string;
  scout_type: ScoutType;
  competition_category?: string | null;
  city: string;
  country: string;
  website_or_social?: string | null;
  contact_phone?: string | null;
  bio_summary?: string | null;
  is_verified: boolean;
  avatar_url?: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface SaveScoutProfileDTO {
  organizationName: string;
  scoutType: ScoutType;
  competitionCategory?: string;
  city: string;
  country: string;
  websiteOrSocial?: string;
  contactPhone?: string;
  bioSummary?: string;
}

export interface ScoutDirectoryFilters {
  q?: string;
  country?: string;
  scoutType?: string;
  onlyVerified?: boolean;
  limit?: number;
  offset?: number;
}

export interface ScoutDirectoryItem extends ScoutProfile {
  active_jobs_count?: number;
}
