export type Timestamp = number;

export interface MediaRef {
  path?: string;
  url?: string;
}

export interface Person {
  uin: string;
  name: string;
  avatar?: MediaRef;
}

export interface Comment {
  id: string;
  author: Person;
  content: string;
  createdAt: number;
  images: MediaRef[];
  replies: Comment[];
}

export interface VideoRef {
  id: string;
  title: string;
  source?: MediaRef;
  cover?: MediaRef;
}

export interface AudioRef {
  title: string;
  source?: MediaRef;
  cover?: MediaRef;
}

export interface PersonVisit {
  person: Person;
  visitedAt: number;
}

export interface Profile {
  uin: string;
  nickname: string;
  avatar?: MediaRef;
  isOwner: boolean;
  spaceName: string;
  description: string;
  signature: string;
}

export interface Stats {
  messages: number;
  blogs: number;
  diaries: number;
  photos: number;
  videos: number;
  boards: number;
  favorites: number;
  shares: number;
  friends: number;
  visitors: number;
}

export interface ArchiveManifest {
  schema: 'qzone-archive';
  schemaVersion: 2;
  generatedAt: number;
  profile: Profile;
  stats: Stats;
}

export interface MessageLocation {
  name: string;
  x?: number;
  y?: number;
}

export interface MessageRepost {
  id: string;
  author: Person;
  content: string;
}

export interface Message {
  id: string;
  author: Person;
  content: string;
  summary: string;
  createdAt: number;
  source: string;
  location?: MessageLocation;
  images: MediaRef[];
  videos: VideoRef[];
  voices: MediaRef[];
  audios: MediaRef[];
  magics: MediaRef[];
  repost?: MessageRepost;
  comments: Comment[];
  likes: Person[];
  commentCount: number;
  likeCount: number;
  recentVisitorCount: number;
  recentVisitors: PersonVisit[];
  deleted?: true;
}

export interface MessageIndex {
  id: string;
  createdAt: number;
  summary: string;
  imageCount: number;
  videoCount: number;
  thumbs: MediaRef[];
  commentCount: number;
  likeCount: number;
}

export interface Article {
  id: string;
  title: string;
  category: string;
  summary: string;
  createdAt: number;
  contentHtml: string;
  images: MediaRef[];
  comments: Comment[];
  likes: Person[];
  commentCount: number;
  likeCount: number;
}

export interface ArticleIndex {
  id: string;
  title: string;
  category: string;
  summary: string;
  createdAt: number;
  hasContent: boolean;
  hasImages: boolean;
  commentCount: number;
  likeCount: number;
}

export interface Photo {
  id: string;
  name: string;
  description: string;
  createdAt: number;
  takenAt: number;
  isVideo: boolean;
  source?: MediaRef;
  cover?: MediaRef;
  comments: Comment[];
  likes: Person[];
  commentCount: number;
  likeCount: number;
}

export interface Album {
  id: string;
  name: string;
  description: string;
  category: string;
  createdAt: number;
  updatedAt: number;
  cover?: MediaRef;
  noAccess: boolean;
  photos: Photo[];
  comments: Comment[];
  likes: Person[];
  commentCount: number;
  likeCount: number;
}

export interface AlbumIndex {
  id: string;
  name: string;
  description: string;
  category: string;
  createdAt: number;
  updatedAt: number;
  cover?: MediaRef;
  photoCount: number;
  commentCount: number;
  likeCount: number;
  noAccess: boolean;
}

export interface Video {
  id: string;
  title: string;
  description: string;
  summary: string;
  createdAt: number;
  isLocal: boolean;
  source?: MediaRef;
  cover?: MediaRef;
  externalUrl: string;
  comments: Comment[];
  likes: Person[];
  commentCount: number;
  likeCount: number;
}

export interface VideoIndex {
  id: string;
  title: string;
  summary: string;
  createdAt: number;
  isLocal: boolean;
  source?: MediaRef;
  cover?: MediaRef;
  commentCount: number;
  likeCount: number;
}

export interface Board {
  id: string;
  author: Person;
  contentHtml: string;
  summary: string;
  createdAt: number;
  secret: boolean;
  replies: Comment[];
  replyCount: number;
}

export interface BoardIndex {
  id: string;
  author: Person;
  summary: string;
  createdAt: number;
  secret: boolean;
  replyCount: number;
}

export interface BoardAuthor {
  message: string;
  sign: string;
}

export interface Favorite {
  id: string;
  type: number;
  typeLabel: string;
  createdAt: number;
  author: Person;
  title: string;
  summary: string;
  reason: string;
  body: string;
  webUrl: string;
  shareUrl: string;
  originalUrl: string;
  userAgent: string;
  images: MediaRef[];
  videos: VideoRef[];
  audios: AudioRef[];
}

export interface FavoriteIndex {
  id: string;
  type: number;
  typeLabel: string;
  createdAt: number;
  author: Person;
  title: string;
  summary: string;
  imageCount: number;
  thumbs: MediaRef[];
  videoCount: number;
  audioCount: number;
}

export interface Share {
  id: string;
  author: Person;
  type: number;
  typeLabel: string;
  createdAt: number;
  description: string;
  summary: string;
  sourceTitle: string;
  sourceDescription: string;
  sourceUrl: string;
  sourceFromName: string;
  sourceFromUrl: string;
  sourceCount: number;
  sourceImages: MediaRef[];
  comments: Comment[];
  likes: Person[];
  commentCount: number;
  likeCount: number;
  visitorCount: number;
}

export interface ShareIndex {
  id: string;
  author: Person;
  type: number;
  typeLabel: string;
  createdAt: number;
  summary: string;
  sourceTitle: string;
  sourceUrl: string;
  sourceFromName: string;
  sourceCount: number;
  sourceImageCount: number;
  sourceThumbs: MediaRef[];
  commentCount: number;
  likeCount: number;
  visitorCount: number;
}

export interface VisitorItem {
  id: string;
  title: string;
  url: string;
  image?: MediaRef;
}

export interface Visitor {
  id: string;
  visitor: Person;
  visitedAt: number;
  source: number;
  platform: number;
  serviceSource: number;
  hideFrom: number;
  hidden: boolean;
  yellow: number;
  superVip: number;
  viewed: {
    messages: VisitorItem[];
    blogs: VisitorItem[];
    photos: VisitorItem[];
    shares: VisitorItem[];
  };
  coVisitors: PersonVisit[];
}

export interface VisitorIndex {
  id: string;
  visitor: Person;
  visitedAt: number;
  source: number;
  platform: number;
  hidden: boolean;
  yellow: number;
  superVip: number;
  messageCount: number;
  blogCount: number;
  photoCount: number;
  shareCount: number;
  coVisitorCount: number;
}

export interface Friend {
  uin: string;
  nickname: string;
  remark: string;
  searchField: string;
  avatar?: MediaRef;
  groupName: string;
  groupId: number;
  addedAt: number;
  intimacyScore: number;
  care: boolean;
  isFriend: boolean;
  deleted: boolean;
  zoneAccess: boolean | null;
}

export interface NormalizeOptions {
  module?: string;
  prefix?: string;
  defaultRoot?: string;
  resolvePath?: (candidate: string) => string | boolean | null | undefined;
  isOwner?: boolean;
  uin?: string | number;
  localAvatar?: string;
  avatarSize?: number;
  [key: string]: unknown;
}

export interface QZoneArchiveV2Api {
  SCHEMA: 'qzone-archive';
  SCHEMA_VERSION: 2;
  schema: 'qzone-archive';
  schemaVersion: 2;
  MANIFEST_PATH: string;
  STAT_KEYS: string[];

  parseTimestamp(value: unknown): number;
  pickTimestamp(candidates: unknown[]): number;
  formatTime(value: unknown): string;
  yearKey(value: unknown): string;

  htmlToText(html: unknown): string;
  summaryText(value: unknown, max?: number): string;
  decodeBase64Utf8(value: unknown): string;
  decodeMaybeBase64Html(value: unknown): string;
  rewriteHtmlLocalPaths(html: unknown, options?: NormalizeOptions): string;

  manifestPath(): string;
  docPath(docKey: string): string;
  indexDocKey(moduleName: string): string;
  indexDocPath(moduleName: string): string;
  yearDocKey(moduleName: string, year: string | number): string;
  yearDocPath(moduleName: string, year: string | number): string;
  albumDocKey(albumId: string): string;
  albumDocPath(albumId: string): string;
  encodeAlbumId(albumId: string): string;
  boardsAuthorDocKey(): string;
  boardsAuthorDocPath(): string;
  deletedMessagesDocKey(): string;
  deletedMessagesDocPath(): string;
  serializeManifest(manifest: ArchiveManifest): string;
  serializeDoc(docKey: string, value: unknown): string;
  parseManifestScript(source: string): ArchiveManifest | null;
  isV2Manifest(manifest: unknown): boolean;

  isRemoteUrl(value: unknown): boolean;
  normalizeLocalPath(rawPath: string, options?: NormalizeOptions): string;
  mediaRef(localPath: unknown, url: unknown, options?: NormalizeOptions): MediaRef | null;
  normalizeMediaItem(raw: unknown, options?: NormalizeOptions): MediaRef | null;
  normalizeMediaList(list: unknown, options?: NormalizeOptions): MediaRef[];
  normalizeMediaRef(source: unknown, options?: NormalizeOptions): MediaRef | null;
  normalizeVideoRef(raw: unknown, options?: NormalizeOptions): VideoRef;
  normalizeVideoRefs(list: unknown, options?: NormalizeOptions): VideoRef[];
  normalizeAudioRef(raw: unknown, options?: NormalizeOptions): AudioRef;
  normalizeAudioRefs(list: unknown, options?: NormalizeOptions): AudioRef[];

  normalizePerson(raw: unknown, options?: NormalizeOptions): Person;
  normalizePeople(list: unknown, options?: NormalizeOptions): Person[];
  normalizePersonVisit(raw: unknown, options?: NormalizeOptions): PersonVisit;
  normalizePersonVisits(list: unknown, options?: NormalizeOptions): PersonVisit[];
  normalizeComment(raw: unknown, options?: NormalizeOptions): Comment;
  normalizeComments(list: unknown, options?: NormalizeOptions): Comment[];

  normalizeMessage(raw: unknown, options?: NormalizeOptions): Message;
  normalizeMessages(list: unknown, options?: NormalizeOptions): Message[];
  messageIndexFrom(message: Message): MessageIndex;
  messagesIndexFrom(messages: Message[]): MessageIndex[];
  normalizeArticle(raw: unknown, options?: NormalizeOptions): Article;
  normalizeArticles(list: unknown, options?: NormalizeOptions): Article[];
  articleIndexFrom(article: Article): ArticleIndex;
  articlesIndexFrom(articles: Article[]): ArticleIndex[];
  normalizePhoto(raw: unknown, options?: NormalizeOptions): Photo;
  normalizeAlbum(raw: unknown, options?: NormalizeOptions): Album;
  normalizeAlbums(list: unknown, options?: NormalizeOptions): Album[];
  albumIndexFrom(album: Album): AlbumIndex;
  albumsIndexFrom(albums: Album[]): AlbumIndex[];
  normalizeVideo(raw: unknown, options?: NormalizeOptions): Video;
  normalizeVideos(list: unknown, options?: NormalizeOptions): Video[];
  videoIndexFrom(video: Video): VideoIndex;
  videosIndexFrom(videos: Video[]): VideoIndex[];
  normalizeBoard(raw: unknown, options?: NormalizeOptions): Board;
  normalizeBoards(list: unknown, options?: NormalizeOptions): Board[];
  boardIndexFrom(board: Board): BoardIndex;
  boardsIndexFrom(boards: Board[]): BoardIndex[];
  normalizeBoardAuthor(raw: unknown, options?: NormalizeOptions): BoardAuthor;
  favoriteTypeLabel(type: number): string;
  shareTypeLabel(type: number): string;
  normalizeFavorite(raw: unknown, options?: NormalizeOptions): Favorite;
  normalizeFavorites(list: unknown, options?: NormalizeOptions): Favorite[];
  favoriteIndexFrom(favorite: Favorite): FavoriteIndex;
  favoritesIndexFrom(favorites: Favorite[]): FavoriteIndex[];
  normalizeShare(raw: unknown, options?: NormalizeOptions): Share;
  normalizeShares(list: unknown, options?: NormalizeOptions): Share[];
  shareIndexFrom(share: Share): ShareIndex;
  sharesIndexFrom(shares: Share[]): ShareIndex[];
  normalizeVisitorItem(raw: unknown, options?: NormalizeOptions): VisitorItem;
  normalizeVisitorItems(list: unknown, options?: NormalizeOptions): VisitorItem[];
  normalizeVisitor(raw: unknown, options?: NormalizeOptions): Visitor;
  normalizeVisitors(list: unknown, options?: NormalizeOptions): Visitor[];
  visitorIndexFrom(visitor: Visitor): VisitorIndex;
  visitorsIndexFrom(visitors: Visitor[]): VisitorIndex[];
  normalizeFriend(raw: unknown, options?: NormalizeOptions): Friend | null;
  normalizeFriends(list: unknown, options?: NormalizeOptions): Friend[];
  normalizeProfile(raw: unknown, options?: NormalizeOptions): Profile;
  normalizeStats(raw: unknown): Stats;
  buildManifest(input: Partial<ArchiveManifest> & { profile?: Partial<Profile>; stats?: Partial<Stats> }, options?: NormalizeOptions): ArchiveManifest;
  normalizeManifest(input: unknown, options?: NormalizeOptions): ArchiveManifest;

  writeDocWithApi(api: unknown, docKey: string, value: unknown): Promise<unknown>;
  writeManifestWithApi(api: unknown, manifest: ArchiveManifest): Promise<unknown>;
}

declare const QZoneArchiveV2: QZoneArchiveV2Api;
export default QZoneArchiveV2;
