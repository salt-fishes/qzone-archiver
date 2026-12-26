export interface FriendLike {
  uin?: string | number;
  uin64?: string | number;
  fuin?: string | number;
  id?: string | number;
  nickname?: string;
  nick?: string;
  name?: string;
  remark?: string;
  searchField?: string;
  img?: string;
  avatar?: string;
  portrait?: string;
  poster?: PersonLike;
  [key: string]: unknown;
}

export type PersonLike = FriendLike;

export interface NormalizedFriend {
  uin: string;
  nickname: string;
  remark: string;
  searchField: string;
  avatar: string;
}

export interface NormalizedUserProfile {
  uin: string;
  nickname: string;
  avatar: string;
}

export interface QZoneFieldsApi {
  cleanUin(value: unknown): string;
  fallbackAvatar(uin: unknown, size?: number): string;
  qzoneAvatarUrl(uin: unknown, options?: { size?: number; host?: number }): string;
  avatarUrlCandidates(uin: unknown, options?: { size?: number }): string[];
  personName(raw: unknown, fallback?: string): string;
  personUin(raw: unknown): string;
  friendNickname(raw: unknown): string;
  friendRemark(raw: unknown): string;
  friendSearchField(raw: unknown): string;
  friendDisplayName(
    raw: unknown,
    options?: { fallback?: string; combined?: boolean },
  ): string;
  pickAvatarUrl(raw: unknown): string;
  friendAvatar(raw: unknown, size?: number): string;
  normalizeFriend(raw: unknown): NormalizedFriend | null;
  normalizeFriendList(items: unknown): NormalizedFriend[];
  mergeFriendItems(primary: unknown, extra: unknown): NormalizedFriend[];
  commentAuthor(comment: unknown): { uin: string; name: string };
  unwrapUserInfo(payload: unknown): Record<string, unknown>;
  userNickname(raw: unknown): string;
  normalizeUserProfile(
    payload: unknown,
    options?: { uin?: string | number; avatarSize?: number },
  ): NormalizedUserProfile;
}

declare const QZoneFields: QZoneFieldsApi;
export default QZoneFields;
