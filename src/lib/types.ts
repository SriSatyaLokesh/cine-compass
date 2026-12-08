export type VenueMode = 'cinema' | 'bar' | 'liquor';

export type OpenStatus = 'verified_open' | 'unconfirmed' | 'closed';

export interface Coordinates {
  lat: number;
  lng: number;
}

export interface Venue {
  osmId: string;
  name: string;
  mode: VenueMode;
  coords: Coordinates;
  address?: string;
  website?: string;
  openingHoursRaw?: string;
}

export interface Screening {
  title: string;
  format: '35mm' | 'DCP' | 'IMAX' | 'Standard';
  startTime: Date;
  runtimeMinutes: number;
}

export interface RankedTarget {
  venue: Venue;
  distanceMeters: number;
  bearingDegrees: number;
  walkMinutes: number;
  openStatus: OpenStatus;
  closesAt?: Date;
  nextScreening?: Screening;
  travelBufferMinutes?: number;
  showtimeSource?: 'live' | 'simulated';
}
