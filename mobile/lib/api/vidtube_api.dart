import 'dart:convert';
import 'package:http/http.dart' as http;

class VideoItem {
  final String id;
  final String title;
  final String category;
  final int? durationSeconds;
  final int viewCount;
  final String? thumbnailUrl;
  final String? publishedAt;
  final String channelId;
  final String channelName;
  final String channelHandle;

  const VideoItem({
    required this.id,
    required this.title,
    required this.category,
    required this.viewCount,
    required this.channelId,
    required this.channelName,
    required this.channelHandle,
    this.durationSeconds,
    this.thumbnailUrl,
    this.publishedAt,
  });

  factory VideoItem.fromJson(Map<String, dynamic> json) {
    final chRaw = json['channel'] ?? json['channels'];
    final ch = chRaw is List && chRaw.isNotEmpty
        ? (chRaw.first as Map<String, dynamic>)
        : (chRaw is Map<String, dynamic> ? chRaw : const <String, dynamic>{});
    return VideoItem(
      id: json['id'] as String,
      title: json['title'] as String? ?? '',
      category: json['category'] as String? ?? 'general',
      durationSeconds: (json['duration_seconds'] as num?)?.toInt(),
      viewCount: (json['view_count'] as num?)?.toInt() ?? 0,
      thumbnailUrl: json['thumbnail_url'] as String?,
      publishedAt: json['published_at'] as String?,
      channelId: (ch['id'] ?? json['channel_id'] ?? '') as String,
      channelName: (ch['name'] ?? json['channel_name'] ?? 'Creator') as String,
      channelHandle: (ch['handle'] ?? json['channel_handle'] ?? '') as String,
    );
  }
}

class WatchDetails {
  final String id;
  final String title;
  final String description;
  final String category;
  final List<String> tags;
  final String status;
  final String visibility;
  final int viewCount;
  final int likeCount;
  final int dislikeCount;
  final int commentCount;
  final bool isAgeRestricted;
  final String? thumbnailUrl;
  final String? playbackHlsUrl;
  final String channelId;
  final String channelName;
  final String channelHandle;
  final int subscriberCount;

  const WatchDetails({
    required this.id,
    required this.title,
    required this.description,
    required this.category,
    required this.tags,
    required this.status,
    required this.visibility,
    required this.viewCount,
    required this.likeCount,
    required this.dislikeCount,
    required this.commentCount,
    required this.isAgeRestricted,
    required this.channelId,
    required this.channelName,
    required this.channelHandle,
    required this.subscriberCount,
    this.thumbnailUrl,
    this.playbackHlsUrl,
  });

  factory WatchDetails.fromJson(Map<String, dynamic> json) {
    final chRaw = json['channel'] ?? json['channels'];
    final ch = chRaw is List && chRaw.isNotEmpty
        ? (chRaw.first as Map<String, dynamic>)
        : (chRaw is Map<String, dynamic> ? chRaw : const <String, dynamic>{});
    final rawPlayback = json['playback_hls_url'] as String? ?? json['provider_asset_id'] as String?;
    return WatchDetails(
      id: json['id'] as String,
      title: json['title'] as String? ?? '',
      description: json['description'] as String? ?? '',
      category: json['category'] as String? ?? 'general',
      tags: (json['tags'] as List<dynamic>? ?? const []).map((e) => e.toString()).toList(),
      status: json['status'] as String? ?? 'ready',
      visibility: json['visibility'] as String? ?? 'public',
      viewCount: (json['view_count'] as num?)?.toInt() ?? 0,
      likeCount: (json['like_count'] as num?)?.toInt() ?? 0,
      dislikeCount: (json['dislike_count'] as num?)?.toInt() ?? 0,
      commentCount: (json['comment_count'] as num?)?.toInt() ?? 0,
      isAgeRestricted: json['is_age_restricted'] as bool? ?? false,
      thumbnailUrl: json['thumbnail_url'] as String?,
      playbackHlsUrl: rawPlayback != null && rawPlayback.startsWith('http') ? rawPlayback : null,
      channelId: (ch['id'] ?? json['channel_id'] ?? '') as String,
      channelName: (ch['name'] ?? 'Creator') as String,
      channelHandle: (ch['handle'] ?? '') as String,
      subscriberCount: (ch['subscriber_count'] as num?)?.toInt() ?? 0,
    );
  }
}

class CommentItem {
  final String id;
  final String body;
  final int likeCount;
  final String authorName;
  final String createdAt;

  const CommentItem({
    required this.id,
    required this.body,
    required this.likeCount,
    required this.authorName,
    required this.createdAt,
  });

  factory CommentItem.fromJson(Map<String, dynamic> json) {
    final author = (json['author'] as Map<String, dynamic>?) ?? const {};
    return CommentItem(
      id: json['id'] as String,
      body: json['body'] as String? ?? '',
      likeCount: (json['like_count'] as num?)?.toInt() ?? 0,
      authorName: (author['display_name'] ?? json['author_name'] ?? 'Viewer') as String,
      createdAt: json['created_at'] as String? ?? '',
    );
  }
}

class ChannelDetails {
  final String id;
  final String handle;
  final String name;
  final String description;
  final int subscriberCount;
  final int videoCount;
  final List<VideoItem> videos;

  const ChannelDetails({
    required this.id,
    required this.handle,
    required this.name,
    required this.description,
    required this.subscriberCount,
    required this.videoCount,
    required this.videos,
  });
}

/// Connects directly to our live Supabase Postgres + RLS + pgvector REST/RPC API
/// by default so the Android APK works out-of-the-box on any phone, while also
/// supporting a custom Next.js API server URL via Settings.
class VidTubeApi {
  static const String defaultSupabaseUrl = String.fromEnvironment(
    'SUPABASE_URL',
    defaultValue: 'https://htrrkftrezouxhnguibs.supabase.co',
  );
  static const String defaultSupabaseKey = String.fromEnvironment(
    'SUPABASE_PUBLISHABLE_KEY',
    defaultValue: 'sb_publishable_C4as9m7vtOXV5UlqpqcuFg_EjY14fUN',
  );

  String baseUrl;
  String supabaseKey;
  String? bearerToken;

  VidTubeApi({
    String? baseUrl,
    this.supabaseKey = defaultSupabaseKey,
    this.bearerToken,
  }) : baseUrl = (baseUrl ?? defaultSupabaseUrl).replaceAll(RegExp(r'/+$'), '');

  bool get isSupabaseDirect => baseUrl.contains('.supabase.co');

  Map<String, String> get _headers => {
        'Content-Type': 'application/json',
        if (isSupabaseDirect) 'apikey': supabaseKey,
        if (bearerToken != null) 'Authorization': 'Bearer $bearerToken',
      };

  /// Returns bundled local asset path for `/posters/*.png`, or full network URL
  String? resolveLocalAsset(String? url) {
    if (url != null && url.startsWith('/posters/')) {
      return 'assets$url';
    }
    return null;
  }

  String? resolveMediaUrl(String? url) {
    if (url == null || url.isEmpty) return null;
    if (url.startsWith('http://') || url.startsWith('https://')) return url;
    if (isSupabaseDirect) return null;
    if (url.startsWith('/')) return '$baseUrl$url';
    return '$baseUrl/$url';
  }

  Future<List<VideoItem>> fetchHomeFeed({String? category}) async {
    if (isSupabaseDirect) {
      final params = <String, String>{
        'select': 'id,title,category,duration_seconds,thumbnail_url,view_count,published_at,channels!inner(id,handle,name,avatar_url)',
        'visibility': 'eq.public',
        'status': 'eq.ready',
        'order': 'published_at.desc',
        'limit': '24',
        if (category != null && category.isNotEmpty) 'category': 'eq.$category',
      };
      final uri = Uri.parse('$baseUrl/rest/v1/videos').replace(queryParameters: params);
      final res = await http.get(uri, headers: _headers).timeout(const Duration(seconds: 15));
      if (res.statusCode != 200) throw Exception('Failed to load feed (HTTP ${res.statusCode})');
      final list = jsonDecode(res.body) as List<dynamic>;
      return list.map((e) => VideoItem.fromJson(e as Map<String, dynamic>)).toList();
    }

    final uri = Uri.parse('$baseUrl/api/feed/home').replace(
      queryParameters: {
        'limit': '24',
        if (category != null && category.isNotEmpty) 'category': category,
      },
    );
    final res = await http.get(uri, headers: _headers).timeout(const Duration(seconds: 15));
    if (res.statusCode != 200) throw Exception('Failed to load feed (HTTP ${res.statusCode})');
    final body = jsonDecode(res.body) as Map<String, dynamic>;
    final list = (body['items'] as List<dynamic>? ?? []);
    return list.map((e) => VideoItem.fromJson(e as Map<String, dynamic>)).toList();
  }

  Future<List<VideoItem>> fetchTrending({String? category}) async {
    if (isSupabaseDirect) {
      final params = <String, String>{
        'select': 'id,title,category,duration_seconds,thumbnail_url,view_count,published_at,channels!inner(id,handle,name,avatar_url)',
        'visibility': 'eq.public',
        'status': 'eq.ready',
        'order': 'view_count.desc,published_at.desc',
        'limit': '24',
        if (category != null && category.isNotEmpty) 'category': 'eq.$category',
      };
      final uri = Uri.parse('$baseUrl/rest/v1/videos').replace(queryParameters: params);
      final res = await http.get(uri, headers: _headers).timeout(const Duration(seconds: 15));
      if (res.statusCode != 200) throw Exception('Failed to load trending (HTTP ${res.statusCode})');
      final list = jsonDecode(res.body) as List<dynamic>;
      return list.map((e) => VideoItem.fromJson(e as Map<String, dynamic>)).toList();
    }

    final uri = Uri.parse('$baseUrl/api/feed/trending').replace(
      queryParameters: {
        'limit': '24',
        if (category != null && category.isNotEmpty) 'category': category,
      },
    );
    final res = await http.get(uri, headers: _headers).timeout(const Duration(seconds: 15));
    if (res.statusCode != 200) throw Exception('Failed to load trending (HTTP ${res.statusCode})');
    final body = jsonDecode(res.body) as Map<String, dynamic>;
    final list = (body['items'] as List<dynamic>? ?? []);
    return list.map((e) => VideoItem.fromJson(e as Map<String, dynamic>)).toList();
  }

  Future<List<VideoItem>> search(String query, {String? category}) async {
    if (isSupabaseDirect) {
      final uri = Uri.parse('$baseUrl/rest/v1/rpc/search_videos_fts');
      final res = await http
          .post(
            uri,
            headers: _headers,
            body: jsonEncode({
              'p_query': query,
              'p_category': (category != null && category.isNotEmpty) ? category : null,
              'p_limit': 24,
              'p_offset': 0,
            }),
          )
          .timeout(const Duration(seconds: 15));
      if (res.statusCode != 200) throw Exception('Search failed (HTTP ${res.statusCode})');
      final list = jsonDecode(res.body) as List<dynamic>;
      return list.map((e) => VideoItem.fromJson(e as Map<String, dynamic>)).toList();
    }

    final uri = Uri.parse('$baseUrl/api/search').replace(
      queryParameters: {
        'q': query,
        'mode': 'hybrid',
        'limit': '24',
        if (category != null && category.isNotEmpty) 'category': category,
      },
    );
    final res = await http.get(uri, headers: _headers).timeout(const Duration(seconds: 15));
    if (res.statusCode != 200) throw Exception('Search failed (HTTP ${res.statusCode})');
    final body = jsonDecode(res.body) as Map<String, dynamic>;
    final list = (body['items'] as List<dynamic>? ?? []);
    return list.map((e) => VideoItem.fromJson(e as Map<String, dynamic>)).toList();
  }

  Future<WatchDetails> fetchVideo(String videoId) async {
    if (isSupabaseDirect) {
      final uri = Uri.parse('$baseUrl/rest/v1/videos').replace(
        queryParameters: {
          'select': '*,channels!inner(id,handle,name,avatar_url,subscriber_count)',
          'id': 'eq.$videoId',
          'limit': '1',
        },
      );
      final res = await http.get(uri, headers: _headers).timeout(const Duration(seconds: 15));
      if (res.statusCode != 200) throw Exception('Failed to load video (HTTP ${res.statusCode})');
      final list = jsonDecode(res.body) as List<dynamic>;
      if (list.isEmpty) throw Exception('Video not found or private');
      return WatchDetails.fromJson(list.first as Map<String, dynamic>);
    }

    final uri = Uri.parse('$baseUrl/api/videos/$videoId');
    final res = await http.get(uri, headers: _headers).timeout(const Duration(seconds: 15));
    if (res.statusCode != 200) {
      final err = jsonDecode(res.body) as Map<String, dynamic>;
      throw Exception(err['error'] ?? 'Failed to load video');
    }
    final body = jsonDecode(res.body) as Map<String, dynamic>;
    return WatchDetails.fromJson(body['video'] as Map<String, dynamic>);
  }

  Future<List<VideoItem>> fetchRelated(String videoId) async {
    if (isSupabaseDirect) {
      // Query other ready public videos (or pgvector recommend_videos when embedding exists)
      final uri = Uri.parse('$baseUrl/rest/v1/videos').replace(
        queryParameters: {
          'select': 'id,title,category,duration_seconds,thumbnail_url,view_count,published_at,channels!inner(id,handle,name,avatar_url)',
          'visibility': 'eq.public',
          'status': 'eq.ready',
          'id': 'neq.$videoId',
          'order': 'view_count.desc',
          'limit': '10',
        },
      );
      final res = await http.get(uri, headers: _headers).timeout(const Duration(seconds: 15));
      if (res.statusCode != 200) return const [];
      final list = jsonDecode(res.body) as List<dynamic>;
      return list.map((e) => VideoItem.fromJson(e as Map<String, dynamic>)).toList();
    }

    final uri = Uri.parse('$baseUrl/api/videos/$videoId/related?limit=10');
    final res = await http.get(uri, headers: _headers).timeout(const Duration(seconds: 15));
    if (res.statusCode != 200) return const [];
    final body = jsonDecode(res.body) as Map<String, dynamic>;
    final list = (body['items'] as List<dynamic>? ?? []);
    return list.map((e) => VideoItem.fromJson(e as Map<String, dynamic>)).toList();
  }

  Future<List<CommentItem>> fetchComments(String videoId, {String sort = 'newest'}) async {
    if (isSupabaseDirect) {
      final uri = Uri.parse('$baseUrl/rest/v1/comments').replace(
        queryParameters: {
          'select': 'id,body,like_count,author_name,created_at',
          'video_id': 'eq.$videoId',
          'status': 'eq.visible',
          'order': sort == 'top' ? 'like_count.desc,created_at.desc' : 'created_at.desc',
          'limit': '30',
        },
      );
      final res = await http.get(uri, headers: _headers).timeout(const Duration(seconds: 15));
      if (res.statusCode != 200) return const [];
      final list = jsonDecode(res.body) as List<dynamic>;
      return list.map((e) => CommentItem.fromJson(e as Map<String, dynamic>)).toList();
    }

    final uri = Uri.parse('$baseUrl/api/videos/$videoId/comments?sort=$sort');
    final res = await http.get(uri, headers: _headers).timeout(const Duration(seconds: 15));
    if (res.statusCode != 200) return const [];
    final body = jsonDecode(res.body) as Map<String, dynamic>;
    final list = (body['comments'] as List<dynamic>? ?? []);
    return list.map((e) => CommentItem.fromJson(e as Map<String, dynamic>)).toList();
  }

  Future<ChannelDetails> fetchChannel(String handle) async {
    if (isSupabaseDirect) {
      final chUri = Uri.parse('$baseUrl/rest/v1/channels').replace(
        queryParameters: {'handle': 'eq.$handle', 'limit': '1'},
      );
      final chRes = await http.get(chUri, headers: _headers).timeout(const Duration(seconds: 15));
      if (chRes.statusCode != 200) throw Exception('Channel lookup failed');
      final chList = jsonDecode(chRes.body) as List<dynamic>;
      if (chList.isEmpty) throw Exception('Channel not found');
      final ch = chList.first as Map<String, dynamic>;

      final vidUri = Uri.parse('$baseUrl/rest/v1/videos').replace(
        queryParameters: {
          'select': 'id,title,category,duration_seconds,thumbnail_url,view_count,published_at,channels!inner(id,handle,name,avatar_url)',
          'channel_id': 'eq.${ch['id']}',
          'visibility': 'eq.public',
          'status': 'eq.ready',
          'order': 'published_at.desc',
          'limit': '30',
        },
      );
      final vidRes = await http.get(vidUri, headers: _headers).timeout(const Duration(seconds: 15));
      final vids = vidRes.statusCode == 200
          ? (jsonDecode(vidRes.body) as List<dynamic>)
              .map((e) => VideoItem.fromJson(e as Map<String, dynamic>))
              .toList()
          : <VideoItem>[];

      return ChannelDetails(
        id: ch['id'] as String,
        handle: ch['handle'] as String,
        name: ch['name'] as String,
        description: ch['description'] as String? ?? '',
        subscriberCount: (ch['subscriber_count'] as num?)?.toInt() ?? 0,
        videoCount: (ch['video_count'] as num?)?.toInt() ?? vids.length,
        videos: vids,
      );
    }

    final uri = Uri.parse('$baseUrl/api/channels/$handle');
    final res = await http.get(uri, headers: _headers).timeout(const Duration(seconds: 15));
    if (res.statusCode != 200) throw Exception('Channel not found (HTTP ${res.statusCode})');
    final body = jsonDecode(res.body) as Map<String, dynamic>;
    final ch = body['channel'] as Map<String, dynamic>;
    final vids = (body['videos'] as List<dynamic>? ?? [])
        .map((e) => VideoItem.fromJson(e as Map<String, dynamic>))
        .toList();
    return ChannelDetails(
      id: ch['id'] as String,
      handle: ch['handle'] as String,
      name: ch['name'] as String,
      description: ch['description'] as String? ?? '',
      subscriberCount: (ch['subscriber_count'] as num?)?.toInt() ?? 0,
      videoCount: (ch['video_count'] as num?)?.toInt() ?? vids.length,
      videos: vids,
    );
  }
}
