import { CompletePlayerProfile } from './player';
import { JobOffer } from './job';

export type ApplicationStatus = 'recibido' | 'revision' | 'preseleccionado' | 'descartado';

export interface Application {
  id: string;
  job_offer_id: string;
  player_id: string;
  cover_message?: string | null;
  status: ApplicationStatus;
  created_at: Date;
  updated_at: Date;
}

export interface ApplicationWithDetails extends Application {
  player: CompletePlayerProfile;
  job?: JobOffer;
}

export interface PlayerApplicationItem extends Application {
  job: JobOffer & {
    club_name?: string;
    organization_name?: string;
  };
}

export interface CreateApplicationDTO {
  jobOfferId: string;
  coverMessage?: string;
}

export interface CandidateFilterQuery {
  preferredFoot?: string;
  minHeight?: number;
  status?: ApplicationStatus;
}
