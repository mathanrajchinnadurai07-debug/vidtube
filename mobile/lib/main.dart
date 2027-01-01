import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:video_player/video_player.dart';
import 'api/vidtube_api.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const VidTubeApp());
}

const kBrandRed = Color(0xFFFF0033);
const kCategories = <String>[
  '',
  'entertainment',
  'tech',
  'education',
  'music',
  'gaming',
  'news',
  'sports',
  'lifestyle',
];

String formatViews(int count) {
  if (count >= 1000000) return '${(count / 1000000).toStringAsFixed(1)}M views';
  if (count >= 1000) return '${(count / 1000).toStringAsFixed(1)}K views';
  return '$count views';
}

String formatDuration(int? seconds) {
  if (seconds == null || seconds <= 0) return '';
  final h = seconds ~/ 3600;
  final m = (seconds % 3600) ~/ 60;
  final s = seconds % 60;
  final mm = h > 0 ? m.toString().padLeft(2, '0') : '$m';
  final ss = s.toString().padLeft(2, '0');
  return h > 0 ? '$h:$mm:$ss' : '$mm:$ss';
}

String formatClock(Duration d) {
  final total = d.inSeconds.clamp(0, 86400);
  return formatDuration(total).isEmpty ? '0:00' : formatDuration(total);
}

class VidTubeApp extends StatefulWidget {
  final VidTubeApi? api;
  const VidTubeApp({super.key, this.api});

  @override
  State<VidTubeApp> createState() => _VidTubeAppState();
}

class _VidTubeAppState extends State<VidTubeApp> {
  late final VidTubeApi _api;
  ThemeMode _themeMode = ThemeMode.dark;
  bool _tamil = false;

  @override
  void initState() {
    super.initState();
    _api = widget.api ?? VidTubeApi();
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'VidTube',
      debugShowCheckedModeBanner: false,
      themeMode: _themeMode,
      theme: ThemeData(
        colorScheme: ColorScheme.fromSeed(
          seedColor: kBrandRed,
          brightness: Brightness.light,
        ),
        scaffoldBackgroundColor: Colors.white,
        useMaterial3: true,
      ),
      darkTheme: ThemeData(
        colorScheme: ColorScheme.fromSeed(
          seedColor: kBrandRed,
          brightness: Brightness.dark,
        ),
        scaffoldBackgroundColor: const Color(0xFF0F0F0F),
        cardColor: const Color(0xFF181818),
        useMaterial3: true,
      ),
      home: MainShell(
        api: _api,
        tamil: _tamil,
        isDark: _themeMode == ThemeMode.dark,
        onToggleLanguage: () => setState(() => _tamil = !_tamil),
        onToggleTheme: () => setState(
          () => _themeMode = _themeMode == ThemeMode.dark ? ThemeMode.light : ThemeMode.dark,
        ),
        onUpdateBaseUrl: (nextUrl) => setState(() {
          _api.baseUrl = nextUrl.replaceAll(RegExp(r'/+$'), '');
        }),
      ),
    );
  }
}

class MainShell extends StatefulWidget {
  final VidTubeApi api;
  final bool tamil;
  final bool isDark;
  final VoidCallback onToggleLanguage;
  final VoidCallback onToggleTheme;
  final ValueChanged<String> onUpdateBaseUrl;

  const MainShell({
    super.key,
    required this.api,
    required this.tamil,
    required this.isDark,
    required this.onToggleLanguage,
    required this.onToggleTheme,
    required this.onUpdateBaseUrl,
  });

  @override
  State<MainShell> createState() => _MainShellState();
}

class _MainShellState extends State<MainShell> {
  int _index = 0;

  void _openServerDialog() {
    final ctrl = TextEditingController(text: widget.api.baseUrl);
    showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Backend Server URL'),
        content: TextField(
          controller: ctrl,
          decoration: const InputDecoration(
            hintText: 'https://vidtube.vercel.app',
            border: OutlineInputBorder(),
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(
            onPressed: () {
              final next = ctrl.text.trim();
              if (next.startsWith('http://') || next.startsWith('https://')) {
                widget.onUpdateBaseUrl(next);
              }
              Navigator.pop(ctx);
            },
            child: const Text('Save'),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final screens = [
      FeedTab(key: ValueKey('home-${widget.api.baseUrl}'), api: widget.api, trending: false, tamil: widget.tamil),
      FeedTab(key: ValueKey('trend-${widget.api.baseUrl}'), api: widget.api, trending: true, tamil: widget.tamil),
      SearchTab(api: widget.api, tamil: widget.tamil),
      LibraryTab(api: widget.api, tamil: widget.tamil),
    ];

    return Scaffold(
      appBar: AppBar(
        backgroundColor: Theme.of(context).scaffoldBackgroundColor,
        surfaceTintColor: Colors.transparent,
        title: Row(
          children: [
            Container(
              width: 30,
              height: 22,
              decoration: BoxDecoration(
                color: kBrandRed,
                borderRadius: BorderRadius.circular(6),
              ),
              child: const Icon(Icons.play_arrow, color: Colors.white, size: 18),
            ),
            const SizedBox(width: 8),
            const Text(
              'VidTube',
              style: TextStyle(fontWeight: FontWeight.w800, letterSpacing: -0.5),
            ),
          ],
        ),
        actions: [
          IconButton(
            tooltip: 'Search',
            icon: const Icon(Icons.search),
            onPressed: () => setState(() => _index = 2),
          ),
          TextButton(
            onPressed: widget.onToggleLanguage,
            style: TextButton.styleFrom(minimumSize: const Size(44, 36)),
            child: Text(
              widget.tamil ? 'EN' : 'தமிழ்',
              style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 12),
            ),
          ),
          IconButton(
            tooltip: 'Toggle theme',
            icon: Icon(widget.isDark ? Icons.light_mode_outlined : Icons.dark_mode_outlined),
            onPressed: widget.onToggleTheme,
          ),
          IconButton(
            tooltip: 'Server Settings',
            icon: const Icon(Icons.settings_outlined),
            onPressed: _openServerDialog,
          ),
        ],
      ),
      body: screens[_index],
      bottomNavigationBar: NavigationBar(
        selectedIndex: _index,
        onDestinationSelected: (i) => setState(() => _index = i),
        destinations: [
          NavigationDestination(
            icon: const Icon(Icons.home_outlined),
            selectedIcon: const Icon(Icons.home),
            label: widget.tamil ? 'முகப்பு' : 'Home',
          ),
          NavigationDestination(
            icon: const Icon(Icons.local_fire_department_outlined),
            selectedIcon: const Icon(Icons.local_fire_department),
            label: widget.tamil ? 'பிரபலமானவை' : 'Trending',
          ),
          NavigationDestination(
            icon: const Icon(Icons.search_outlined),
            selectedIcon: const Icon(Icons.search),
            label: widget.tamil ? 'தேடு' : 'Search',
          ),
          NavigationDestination(
            icon: const Icon(Icons.video_library_outlined),
            selectedIcon: const Icon(Icons.video_library),
            label: widget.tamil ? 'நூலகம்' : 'Library',
          ),
        ],
      ),
    );
  }
}

class YouTubeVideoCard extends StatelessWidget {
  final VidTubeApi api;
  final VideoItem video;
  final String? badge;
  final VoidCallback onTap;
  final VoidCallback? onChannelTap;

  const YouTubeVideoCard({
    super.key,
    required this.api,
    required this.video,
    required this.onTap,
    this.badge,
    this.onChannelTap,
  });

  @override
  Widget build(BuildContext context) {
    final localAsset = api.resolveLocalAsset(video.thumbnailUrl);
    final thumbUrl = api.resolveMediaUrl(video.thumbnailUrl);
    final duration = formatDuration(video.durationSeconds);

    return InkWell(
      onTap: onTap,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          AspectRatio(
            aspectRatio: 16 / 9,
            child: Stack(
              fit: StackFit.expand,
              children: [
                Container(
                  color: const Color(0xFF1F1F1F),
                  child: localAsset != null
                      ? Image.asset(
                          localAsset,
                          fit: BoxFit.cover,
                          errorBuilder: (_, __, ___) => const Center(
                            child: Icon(Icons.play_circle_fill, size: 52, color: Colors.white54),
                          ),
                        )
                      : thumbUrl != null
                          ? Image.network(
                              thumbUrl,
                              fit: BoxFit.cover,
                              errorBuilder: (_, __, ___) => const Center(
                                child: Icon(Icons.play_circle_fill, size: 52, color: Colors.white54),
                              ),
                            )
                          : const Center(
                              child: Icon(Icons.play_circle_fill, size: 52, color: Colors.white54),
                            ),
                ),
                if (badge != null)
                  Positioned(
                    left: 10,
                    top: 10,
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                      decoration: BoxDecoration(
                        color: kBrandRed,
                        borderRadius: BorderRadius.circular(6),
                      ),
                      child: Text(
                        badge!,
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 11,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                    ),
                  ),
                if (duration.isNotEmpty)
                  Positioned(
                    right: 8,
                    bottom: 8,
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                      decoration: BoxDecoration(
                        color: Colors.black87,
                        borderRadius: BorderRadius.circular(4),
                      ),
                      child: Text(
                        duration,
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 11,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ),
                  ),
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 10, 12, 16),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                GestureDetector(
                  onTap: onChannelTap,
                  child: CircleAvatar(
                    radius: 18,
                    backgroundColor: kBrandRed,
                    child: Text(
                      video.channelName.isNotEmpty ? video.channelName[0].toUpperCase() : 'V',
                      style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold),
                    ),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        video.title,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          fontSize: 15,
                          fontWeight: FontWeight.w600,
                          height: 1.25,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        '${video.channelName} · ${formatViews(video.viewCount)} · ${video.category}',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          fontSize: 12,
                          color: Theme.of(context).textTheme.bodySmall?.color?.withValues(alpha: 0.7),
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class FeedTab extends StatefulWidget {
  final VidTubeApi api;
  final bool trending;
  final bool tamil;
  const FeedTab({super.key, required this.api, required this.trending, required this.tamil});

  @override
  State<FeedTab> createState() => _FeedTabState();
}

class _FeedTabState extends State<FeedTab> {
  String _selectedCategory = '';
  late Future<List<VideoItem>> _future;

  @override
  void initState() {
    super.initState();
    _future = _load();
  }

  Future<List<VideoItem>> _load() => widget.trending
      ? widget.api.fetchTrending(category: _selectedCategory)
      : widget.api.fetchHomeFeed(category: _selectedCategory);

  void _selectCategory(String cat) {
    setState(() {
      _selectedCategory = cat;
      _future = _load();
    });
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        SizedBox(
          height: 48,
          child: ListView.separated(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
            itemCount: kCategories.length,
            separatorBuilder: (_, __) => const SizedBox(width: 8),
            itemBuilder: (context, idx) {
              final cat = kCategories[idx];
              final selected = _selectedCategory == cat;
              final label = cat.isEmpty
                  ? (widget.tamil ? 'அனைத்தும்' : 'All')
                  : '${cat[0].toUpperCase()}${cat.substring(1)}';
              return ChoiceChip(
                label: Text(label, style: const TextStyle(fontSize: 12)),
                selected: selected,
                onSelected: (_) => _selectCategory(cat),
              );
            },
          ),
        ),
        Expanded(
          child: FutureBuilder<List<VideoItem>>(
            future: _future,
            builder: (context, snap) {
              if (snap.connectionState == ConnectionState.waiting) {
                return const Center(child: CircularProgressIndicator());
              }
              if (snap.hasError) {
                return Center(
                  child: Padding(
                    padding: const EdgeInsets.all(24),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const Icon(Icons.wifi_off, size: 42, color: Colors.grey),
                        const SizedBox(height: 12),
                        Text('${snap.error}', textAlign: TextAlign.center),
                        const SizedBox(height: 14),
                        FilledButton.icon(
                          onPressed: () => setState(() => _future = _load()),
                          icon: const Icon(Icons.refresh),
                          label: Text(widget.tamil ? 'மீண்டும் முயற்சிக்கவும்' : 'Retry'),
                        ),
                      ],
                    ),
                  ),
                );
              }
              final items = snap.data ?? const [];
              if (items.isEmpty) {
                return Center(
                  child: Text(
                    widget.tamil ? 'இன்னும் காணொளிகள் இல்லை' : 'No videos in this category yet',
                  ),
                );
              }
              return RefreshIndicator(
                onRefresh: () async {
                  final next = _load();
                  setState(() => _future = next);
                  await next;
                },
                child: ListView.builder(
                  itemCount: items.length,
                  itemBuilder: (context, idx) {
                    final v = items[idx];
                    return YouTubeVideoCard(
                      api: widget.api,
                      video: v,
                      badge: widget.trending ? '#${idx + 1}' : null,
                      onTap: () => Navigator.of(context).push(
                        MaterialPageRoute(
                          builder: (_) => WatchScreen(api: widget.api, videoId: v.id, tamil: widget.tamil),
                        ),
                      ),
                      onChannelTap: v.channelHandle.isNotEmpty
                          ? () => Navigator.of(context).push(
                                MaterialPageRoute(
                                  builder: (_) => ChannelScreen(
                                    api: widget.api,
                                    handle: v.channelHandle,
                                    tamil: widget.tamil,
                                  ),
                                ),
                              )
                          : null,
                    );
                  },
                ),
              );
            },
          ),
        ),
      ],
    );
  }
}

class SearchTab extends StatefulWidget {
  final VidTubeApi api;
  final bool tamil;
  const SearchTab({super.key, required this.api, required this.tamil});

  @override
  State<SearchTab> createState() => _SearchTabState();
}

class _SearchTabState extends State<SearchTab> {
  final _ctrl = TextEditingController();
  List<VideoItem> _results = const [];
  bool _loading = false;
  bool _searched = false;
  String? _error;

  Future<void> _search() async {
    final q = _ctrl.text.trim();
    if (q.isEmpty) return;
    setState(() {
      _loading = true;
      _searched = true;
      _error = null;
    });
    try {
      final items = await widget.api.search(q);
      setState(() => _results = items);
    } catch (e) {
      setState(() => _error = e.toString());
    } finally {
      setState(() => _loading = false);
    }
  }

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.all(12),
          child: TextField(
            controller: _ctrl,
            textInputAction: TextInputAction.search,
            onSubmitted: (_) => _search(),
            decoration: InputDecoration(
              hintText: widget.tamil ? 'காணொளிகளைத் தேடுங்கள்...' : 'Search VidTube...',
              prefixIcon: const Icon(Icons.search),
              suffixIcon: IconButton(
                icon: const Icon(Icons.arrow_forward),
                onPressed: _search,
              ),
              border: OutlineInputBorder(borderRadius: BorderRadius.circular(28)),
              contentPadding: const EdgeInsets.symmetric(horizontal: 16),
            ),
          ),
        ),
        if (_loading) const LinearProgressIndicator(),
        if (_error != null)
          Padding(
            padding: const EdgeInsets.all(16),
            child: Text(_error!, style: const TextStyle(color: Colors.redAccent)),
          ),
        Expanded(
          child: !_searched
              ? Center(
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const Icon(Icons.search, size: 48, color: Colors.grey),
                      const SizedBox(height: 8),
                      Text(widget.tamil ? 'காணொளிகள், தலைப்புகள் அல்லது குறிச்சொற்களைத் தேடுங்கள்' : 'Try searching "Kubernetes", "Bunny", or "Tamil"'),
                    ],
                  ),
                )
              : _results.isEmpty
                  ? Center(child: Text(widget.tamil ? 'முடிவுகள் இல்லை' : 'No matching videos'))
                  : ListView.builder(
                      itemCount: _results.length,
                      itemBuilder: (_, i) {
                        final v = _results[i];
                        return YouTubeVideoCard(
                          api: widget.api,
                          video: v,
                          onTap: () => Navigator.of(context).push(
                            MaterialPageRoute(
                              builder: (_) => WatchScreen(api: widget.api, videoId: v.id, tamil: widget.tamil),
                            ),
                          ),
                        );
                      },
                    ),
        ),
      ],
    );
  }
}

class LibraryTab extends StatelessWidget {
  final VidTubeApi api;
  final bool tamil;
  const LibraryTab({super.key, required this.api, required this.tamil});

  @override
  Widget build(BuildContext context) {
    final featuredChannels = const [
      ('blender_open_movies', 'Blender Open Movies', 'CC-BY 3.0 Open Films'),
      ('vidtube_engineering', 'VidTube Engineering', 'HLS & Cloud Benchmarks'),
      ('tamil_tech_academy', 'Tamil Tech Academy (தமிழ் டெக்)', 'Tamil & English Tutorials'),
    ];

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  tamil ? 'VidTube கணக்கு & ஒத்திசைவு' : 'VidTube Account & Sync',
                  style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                ),
                const SizedBox(height: 6),
                Text(
                  tamil
                      ? 'உங்கள் வரலாறு, பின்னர் பார்க்க மற்றும் சந்தாக்களை ஒத்திசைக்க வெப்/Firebase Auth-ஐ இணைக்கவும்.'
                      : 'Connected backend: ${api.baseUrl}\nSign in with Firebase Auth to sync Watch History, Watch Later & Subscriptions.',
                  style: const TextStyle(fontSize: 13),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 16),
        Text(
          tamil ? 'படைப்பாளர் சேனல்கள்' : 'Featured Channels',
          style: const TextStyle(fontSize: 15, fontWeight: FontWeight.bold),
        ),
        const SizedBox(height: 8),
        for (final (handle, name, sub) in featuredChannels)
          ListTile(
            leading: CircleAvatar(
              backgroundColor: kBrandRed,
              child: Text(name[0], style: const TextStyle(color: Colors.white)),
            ),
            title: Text(name),
            subtitle: Text('@$handle · $sub'),
            trailing: const Icon(Icons.chevron_right),
            onTap: () => Navigator.of(context).push(
              MaterialPageRoute(
                builder: (_) => ChannelScreen(api: api, handle: handle, tamil: tamil),
              ),
            ),
          ),
      ],
    );
  }
}

class ChannelScreen extends StatefulWidget {
  final VidTubeApi api;
  final String handle;
  final bool tamil;
  const ChannelScreen({super.key, required this.api, required this.handle, required this.tamil});

  @override
  State<ChannelScreen> createState() => _ChannelScreenState();
}

class _ChannelScreenState extends State<ChannelScreen> {
  late Future<ChannelDetails> _future;

  @override
  void initState() {
    super.initState();
    _future = widget.api.fetchChannel(widget.handle);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text('@${widget.handle}')),
      body: FutureBuilder<ChannelDetails>(
        future: _future,
        builder: (context, snap) {
          if (snap.connectionState == ConnectionState.waiting) {
            return const Center(child: CircularProgressIndicator());
          }
          if (snap.hasError) {
            return Center(child: Text('${snap.error}'));
          }
          final ch = snap.data!;
          return ListView(
            children: [
              Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        CircleAvatar(
                          radius: 28,
                          backgroundColor: kBrandRed,
                          child: Text(
                            ch.name.isNotEmpty ? ch.name[0].toUpperCase() : 'C',
                            style: const TextStyle(fontSize: 22, color: Colors.white, fontWeight: FontWeight.bold),
                          ),
                        ),
                        const SizedBox(width: 14),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(ch.name, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
                              Text('@${ch.handle} · ${ch.subscriberCount} subscribers · ${ch.videoCount} videos',
                                  style: const TextStyle(fontSize: 12)),
                            ],
                          ),
                        ),
                      ],
                    ),
                    if (ch.description.isNotEmpty) ...[
                      const SizedBox(height: 12),
                      Text(ch.description, style: const TextStyle(fontSize: 13)),
                    ],
                  ],
                ),
              ),
              const Divider(height: 1),
              for (final v in ch.videos)
                YouTubeVideoCard(
                  api: widget.api,
                  video: v,
                  onTap: () => Navigator.of(context).push(
                    MaterialPageRoute(
                      builder: (_) => WatchScreen(api: widget.api, videoId: v.id, tamil: widget.tamil),
                    ),
                  ),
                ),
            ],
          );
        },
      ),
    );
  }
}

class WatchScreen extends StatefulWidget {
  final VidTubeApi api;
  final String videoId;
  final bool tamil;
  const WatchScreen({super.key, required this.api, required this.videoId, required this.tamil});

  @override
  State<WatchScreen> createState() => _WatchScreenState();
}

class _WatchScreenState extends State<WatchScreen> {
  WatchDetails? _video;
  List<VideoItem> _related = const [];
  List<CommentItem> _comments = const [];
  VideoPlayerController? _player;
  bool _showControls = true;
  bool _descExpanded = false;
  bool _muted = false;
  double _speed = 1.0;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _error = null);
    try {
      final details = await widget.api.fetchVideo(widget.videoId);
      if (!mounted) return;
      setState(() => _video = details);

      // Load Up Next & Comments in parallel
      Future.wait([
        widget.api.fetchRelated(widget.videoId),
        widget.api.fetchComments(widget.videoId),
      ]).then((res) {
        if (!mounted) return;
        setState(() {
          _related = res[0] as List<VideoItem>;
          _comments = res[1] as List<CommentItem>;
        });
      });

      if (details.playbackHlsUrl != null && details.playbackHlsUrl!.isNotEmpty) {
        final ctrl = VideoPlayerController.networkUrl(Uri.parse(details.playbackHlsUrl!));
        await ctrl.initialize();
        ctrl.addListener(() {
          if (mounted) setState(() {});
        });
        if (!mounted) {
          await ctrl.dispose();
          return;
        }
        setState(() => _player = ctrl);
        await ctrl.play();
      }
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    }
  }

  void _seekRelative(int deltaSeconds) {
    final p = _player;
    if (p == null || !p.value.isInitialized) return;
    final target = p.value.position + Duration(seconds: deltaSeconds);
    final clamped = target < Duration.zero
        ? Duration.zero
        : (target > p.value.duration ? p.value.duration : target);
    p.seekTo(clamped);
  }

  void _cycleSpeed() {
    const speeds = [0.75, 1.0, 1.25, 1.5, 2.0];
    final next = speeds[(speeds.indexOf(_speed) + 1) % speeds.length];
    _speed = next;
    _player?.setPlaybackSpeed(next);
    setState(() {});
  }

  Future<void> _openFullscreen() async {
    final p = _player;
    if (p == null) return;
    await SystemChrome.setPreferredOrientations([
      DeviceOrientation.landscapeLeft,
      DeviceOrientation.landscapeRight,
    ]);
    await SystemChrome.setEnabledSystemUIMode(SystemUiMode.immersiveSticky);
    if (!mounted) return;
    await Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => Scaffold(
          backgroundColor: Colors.black,
          body: Stack(
            fit: StackFit.expand,
            children: [
              Center(
                child: AspectRatio(
                  aspectRatio: p.value.aspectRatio,
                  child: VideoPlayer(p),
                ),
              ),
              Positioned(
                top: 16,
                right: 16,
                child: IconButton(
                  icon: const Icon(Icons.fullscreen_exit, color: Colors.white, size: 28),
                  onPressed: () => Navigator.of(context).pop(),
                ),
              ),
            ],
          ),
        ),
      ),
    );
    await SystemChrome.setPreferredOrientations([DeviceOrientation.portraitUp]);
    await SystemChrome.setEnabledSystemUIMode(SystemUiMode.edgeToEdge);
  }

  @override
  void dispose() {
    _player?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final v = _video;
    final p = _player;
    final isReady = p != null && p.value.isInitialized;

    return Scaffold(
      appBar: AppBar(
        title: Text(v?.title ?? 'Watch', maxLines: 1, overflow: TextOverflow.ellipsis),
      ),
      body: _error != null
          ? Center(
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(_error!, textAlign: TextAlign.center),
                    const SizedBox(height: 12),
                    FilledButton(onPressed: _load, child: const Text('Retry')),
                  ],
                ),
              ),
            )
          : v == null
              ? const Center(child: CircularProgressIndicator())
              : ListView(
                  children: [
                    // YouTube-style Interactive 16:9 HLS Player
                    AspectRatio(
                      aspectRatio: 16 / 9,
                      child: GestureDetector(
                        onTap: () => setState(() => _showControls = !_showControls),
                        child: Stack(
                          fit: StackFit.expand,
                          children: [
                            Container(
                              color: Colors.black,
                              child: isReady
                                  ? Center(
                                      child: AspectRatio(
                                        aspectRatio: p.value.aspectRatio,
                                        child: VideoPlayer(p),
                                      ),
                                    )
                                  : const Center(child: CircularProgressIndicator(color: kBrandRed)),
                            ),
                            if (_showControls && isReady)
                              Container(
                                color: Colors.black45,
                                child: Column(
                                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                  children: [
                                    Align(
                                      alignment: Alignment.topRight,
                                      child: Padding(
                                        padding: const EdgeInsets.all(8),
                                        child: ActionChip(
                                          label: Text('${_speed}x', style: const TextStyle(color: Colors.white, fontSize: 11)),
                                          backgroundColor: Colors.black54,
                                          onPressed: _cycleSpeed,
                                        ),
                                      ),
                                    ),
                                    Row(
                                      mainAxisAlignment: MainAxisAlignment.center,
                                      children: [
                                        IconButton(
                                          iconSize: 32,
                                          color: Colors.white,
                                          icon: const Icon(Icons.replay_10),
                                          onPressed: () => _seekRelative(-10),
                                        ),
                                        const SizedBox(width: 16),
                                        IconButton(
                                          iconSize: 48,
                                          color: Colors.white,
                                          icon: Icon(p.value.isPlaying ? Icons.pause_circle_filled : Icons.play_circle_filled),
                                          onPressed: () => p.value.isPlaying ? p.pause() : p.play(),
                                        ),
                                        const SizedBox(width: 16),
                                        IconButton(
                                          iconSize: 32,
                                          color: Colors.white,
                                          icon: const Icon(Icons.forward_10),
                                          onPressed: () => _seekRelative(10),
                                        ),
                                      ],
                                    ),
                                    Padding(
                                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                                      child: Row(
                                        children: [
                                          Text(
                                            '${formatClock(p.value.position)} / ${formatClock(p.value.duration)}',
                                            style: const TextStyle(color: Colors.white, fontSize: 11),
                                          ),
                                          Expanded(
                                            child: Slider(
                                              activeColor: kBrandRed,
                                              inactiveColor: Colors.white30,
                                              value: p.value.position.inMilliseconds
                                                  .clamp(0, p.value.duration.inMilliseconds.clamp(1, 999999999))
                                                  .toDouble(),
                                              max: p.value.duration.inMilliseconds.clamp(1, 999999999).toDouble(),
                                              onChanged: (ms) => p.seekTo(Duration(milliseconds: ms.round())),
                                            ),
                                          ),
                                          IconButton(
                                            color: Colors.white,
                                            iconSize: 20,
                                            icon: Icon(_muted ? Icons.volume_off : Icons.volume_up),
                                            onPressed: () {
                                              _muted = !_muted;
                                              p.setVolume(_muted ? 0 : 1);
                                              setState(() {});
                                            },
                                          ),
                                          IconButton(
                                            color: Colors.white,
                                            iconSize: 22,
                                            icon: const Icon(Icons.fullscreen),
                                            onPressed: _openFullscreen,
                                          ),
                                        ],
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                          ],
                        ),
                      ),
                    ),

                    // Video Title & Metadata
                    Padding(
                      padding: const EdgeInsets.fromLTRB(14, 14, 14, 8),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(v.title, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.bold)),
                          const SizedBox(height: 6),
                          GestureDetector(
                            onTap: () => setState(() => _descExpanded = !_descExpanded),
                            child: Text(
                              '${formatViews(v.viewCount)} · ${v.category} · ${_descExpanded ? "Show less" : "more"}',
                              style: TextStyle(
                                fontSize: 12,
                                color: Theme.of(context).textTheme.bodySmall?.color?.withValues(alpha: 0.7),
                              ),
                            ),
                          ),
                          if (_descExpanded && v.description.isNotEmpty) ...[
                            const SizedBox(height: 10),
                            Container(
                              width: double.infinity,
                              padding: const EdgeInsets.all(12),
                              decoration: BoxDecoration(
                                color: Theme.of(context).cardColor,
                                borderRadius: BorderRadius.circular(12),
                              ),
                              child: Text(v.description, style: const TextStyle(fontSize: 13)),
                            ),
                          ],
                        ],
                      ),
                    ),

                    // Channel Row
                    ListTile(
                      leading: CircleAvatar(
                        backgroundColor: kBrandRed,
                        child: Text(
                          v.channelName.isNotEmpty ? v.channelName[0].toUpperCase() : 'C',
                          style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold),
                        ),
                      ),
                      title: Text(v.channelName, style: const TextStyle(fontWeight: FontWeight.w600)),
                      subtitle: Text('${v.subscriberCount} subscribers'),
                      trailing: FilledButton(
                        style: FilledButton.styleFrom(backgroundColor: kBrandRed),
                        onPressed: () => ScaffoldMessenger.of(context).showSnackBar(
                          const SnackBar(content: Text('Sign in via Firebase Auth to subscribe')),
                        ),
                        child: Text(widget.tamil ? 'சந்தா' : 'Subscribe'),
                      ),
                      onTap: () => Navigator.of(context).push(
                        MaterialPageRoute(
                          builder: (_) => ChannelScreen(api: widget.api, handle: v.channelHandle, tamil: widget.tamil),
                        ),
                      ),
                    ),

                    // Action Pill Bar (Like, Dislike, Share, Save)
                    SingleChildScrollView(
                      scrollDirection: Axis.horizontal,
                      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
                      child: Row(
                        children: [
                          ActionChip(
                            avatar: const Icon(Icons.thumb_up_outlined, size: 16),
                            label: Text('${v.likeCount}'),
                            onPressed: () => ScaffoldMessenger.of(context).showSnackBar(
                              const SnackBar(content: Text('Sign in to like videos')),
                            ),
                          ),
                          const SizedBox(width: 8),
                          ActionChip(
                            avatar: const Icon(Icons.thumb_down_outlined, size: 16),
                            label: Text('${v.dislikeCount}'),
                            onPressed: () {},
                          ),
                          const SizedBox(width: 8),
                          ActionChip(
                            avatar: const Icon(Icons.share_outlined, size: 16),
                            label: const Text('Share'),
                            onPressed: () {
                              final url = '${widget.api.baseUrl}/watch/${v.id}';
                              Clipboard.setData(ClipboardData(text: url));
                              ScaffoldMessenger.of(context).showSnackBar(
                                SnackBar(content: Text('Copied $url')),
                              );
                            },
                          ),
                        ],
                      ),
                    ),

                    // Comments Preview
                    Padding(
                      padding: const EdgeInsets.fromLTRB(14, 10, 14, 8),
                      child: Container(
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: Theme.of(context).cardColor,
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'Comments (${_comments.length})',
                              style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
                            ),
                            const SizedBox(height: 8),
                            if (_comments.isEmpty)
                              const Text('No comments yet.', style: TextStyle(fontSize: 12))
                            else
                              for (final c in _comments.take(5))
                                Padding(
                                  padding: const EdgeInsets.only(bottom: 8),
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Text(c.authorName, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 12)),
                                      const SizedBox(height: 2),
                                      Text(c.body, style: const TextStyle(fontSize: 13)),
                                    ],
                                  ),
                                ),
                          ],
                        ),
                      ),
                    ),

                    // Up Next (pgvector Recommendations)
                    if (_related.isNotEmpty) ...[
                      const Padding(
                        padding: EdgeInsets.fromLTRB(14, 12, 14, 6),
                        child: Text('Up Next', style: TextStyle(fontSize: 15, fontWeight: FontWeight.bold)),
                      ),
                      for (final rec in _related)
                        YouTubeVideoCard(
                          api: widget.api,
                          video: rec,
                          onTap: () => Navigator.of(context).pushReplacement(
                            MaterialPageRoute(
                              builder: (_) => WatchScreen(api: widget.api, videoId: rec.id, tamil: widget.tamil),
                            ),
                          ),
                        ),
                    ],
                  ],
                ),
    );
  }
}
