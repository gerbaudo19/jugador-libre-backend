export type PreferredFoot = 'Derecha' | 'Izquierda' | 'Ambidiestro';
export type PlayerGender = 'masculino' | 'femenino';

export interface PlayerProfile {
  id: string;
  user_id: string;
  first_name: string;
  last_name: string;
  gender?: PlayerGender;
  birth_date: string;
  primary_position: string;
  secondary_position?: string | null;
  preferred_foot?: PreferredFoot | null;
  height_cm?: number | null;
  weight_kg?: number | null;
  nationality: string;
  current_city: string;
  current_state?: string | null;
  current_country: string;
  current_address?: string | null;
  has_eu_passport: boolean;
  can_relocate: boolean;
  phone_whatsapp?: string | null;
  bio_summary?: string | null;
  staff_department?: string | null;
  licenses_credentials?: string | null;
  tools_software?: string | null;
  linkedin_url?: string | null;
  website_url?: string | null;
  portfolio_url?: string | null;
  instagram_url?: string | null;
  tiktok_url?: string | null;
  youtube_url?: string | null;
  x_url?: string | null;
  stats_profile_url?: string | null;
  avatar_url?: string | null;
  is_active_search: boolean;
  consent_directory_visibility?: boolean;
  consent_club_notifications?: boolean;
  consent_image_rights?: boolean;
  consent_direct_whatsapp?: boolean;
  guardian_name?: string | null;
  guardian_dni?: string | null;
  guardian_relationship?: string | null;
  consent_updated_at?: Date;
  featured_until?: Date | string | null;
  featured_started_at?: Date | string | null;
  created_at: Date;
  updated_at: Date;
}

export interface PlayerExperience {
  id: string;
  player_id: string;
  club_name: string;
  division_category: string;
  start_year: number;
  end_year?: number | null;
  is_current: boolean;
  achievements_notes?: string | null;
  created_at: Date;
}

export interface VideoLink {
  id: string;
  player_id: string;
  title: string;
  provider: 'youtube' | 'vimeo' | 'google_drive';
  clean_url: string;
  video_id: string;
  is_featured: boolean;
  created_at: Date;
}

export interface CompletePlayerProfile extends PlayerProfile {
  age: number;
  experiences: PlayerExperience[];
  videos: VideoLink[];
  featured_video?: VideoLink | null;
  can_view_contact?: boolean;
  is_featured?: boolean;
}

export interface SavePlayerProfileDTO {
  firstName: string;
  lastName: string;
  gender?: PlayerGender;
  birthDate: string;
  primaryPosition: string;
  secondaryPosition?: string | null;
  preferredFoot?: PreferredFoot | null;
  heightCm?: number | null;
  weightKg?: number | null;
  nationality: string;
  currentCity: string;
  currentState?: string | null;
  currentCountry: string;
  currentAddress?: string | null;
  hasEuPassport?: boolean;
  canRelocate?: boolean;
  phoneWhatsapp?: string | null;
  bioSummary?: string | null;
  staffDepartment?: string | null;
  licensesCredentials?: string | null;
  toolsSoftware?: string | null;
  linkedinUrl?: string | null;
  websiteUrl?: string | null;
  portfolioUrl?: string | null;
  instagramUrl?: string | null;
  tiktokUrl?: string | null;
  youtubeUrl?: string | null;
  xUrl?: string | null;
  statsProfileUrl?: string | null;
  isActiveSearch?: boolean;
  guardianConsent?: boolean;
  guardianName?: string | null;
  guardianDni?: string | null;
  guardianRelationship?: string | null;
  consentDirectoryVisibility?: boolean;
  consentClubNotifications?: boolean;
  consentImageRights?: boolean;
  consentDirectWhatsapp?: boolean;
}

export interface SaveExperienceDTO {
  clubName: string;
  divisionCategory: string;
  startYear: number;
  endYear?: number | null;
  isCurrent?: boolean;
  achievementsNotes?: string;
}

export interface SaveVideoLinkDTO {
  title: string;
  url: string;
  isFeatured?: boolean;
}

export interface PlayerDirectoryFilters {
  q?: string;
  primaryPosition?: string;
  preferredFoot?: PreferredFoot;
  staffDepartment?: string;
  isStaff?: boolean;
  gender?: PlayerGender;
  minAge?: number;
  maxAge?: number;
  minHeight?: number;
  maxHeight?: number;
  minWeight?: number;
  maxWeight?: number;
  nationality?: string;
  country?: string;
  state?: string;
  city?: string;
  hasEuPassport?: boolean;
  canRelocate?: boolean;
  hasVideo?: boolean;
  sortBy?: 'recent' | 'age_asc' | 'age_desc' | 'height_desc';
  limit?: number;
  offset?: number;
}

export interface DirectoryPlayerItem {
  id: string;
  user_id: string;
  first_name: string;
  last_name: string;
  gender?: PlayerGender;
  birth_date: string;
  age: number;
  primary_position: string;
  secondary_position?: string | null;
  preferred_foot?: PreferredFoot | null;
  height_cm?: number | null;
  weight_kg?: number | null;
  nationality: string;
  current_city: string;
  current_state?: string | null;
  current_country: string;
  current_address?: string | null;
  has_eu_passport: boolean;
  can_relocate: boolean;
  phone_whatsapp?: string | null;
  can_view_contact: boolean;
  bio_summary?: string | null;
  staff_department?: string | null;
  licenses_credentials?: string | null;
  tools_software?: string | null;
  linkedin_url?: string | null;
  website_url?: string | null;
  portfolio_url?: string | null;
  instagram_url?: string | null;
  tiktok_url?: string | null;
  youtube_url?: string | null;
  x_url?: string | null;
  stats_profile_url?: string | null;
  avatar_url?: string | null;
  featured_video?: VideoLink | null;
  experiences_count: number;
  is_featured?: boolean;
  featured_until?: string | null;
}

export interface PrivacyAuditLog {
  id: string;
  actor_user_id?: string | null;
  target_user_id?: string | null;
  action: 'CONTACT_VIEWED' | 'CONSENT_UPDATED' | 'DATA_EXPORTED' | 'ACCOUNT_DELETED_ARCO';
  metadata?: Record<string, any>;
  created_at: Date;
}

export interface PlayerDataExportBundle {
  metadata: {
    exported_at: string;
    platform: string;
    legal_framework: string;
    supervisory_authority: string;
  };
  account: {
    id: string;
    email: string;
    role: string;
    created_at: Date;
  } | null;
  profile: CompletePlayerProfile | null;
  consents: {
    consent_directory_visibility: boolean;
    consent_club_notifications: boolean;
    consent_image_rights: boolean;
    consent_direct_whatsapp: boolean;
    guardian_name: string | null;
    guardian_dni: string | null;
    guardian_relationship: string | null;
    consent_updated_at: Date | null;
  };
  applications: any[];
}
