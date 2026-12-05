export enum MediaPurpose {
  AVATAR = 'AVATAR',
  HOTEL_IMAGE = 'HOTEL_IMAGE',
  ROOM_IMAGE = 'ROOM_IMAGE',
}

export const MEDIA_PURPOSE_FOLDERS: Record<MediaPurpose, string> = {
  [MediaPurpose.AVATAR]: 'booking-hotel/avatars',
  [MediaPurpose.HOTEL_IMAGE]: 'booking-hotel/hotels',
  [MediaPurpose.ROOM_IMAGE]: 'booking-hotel/rooms',
};
