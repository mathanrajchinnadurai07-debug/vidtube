import 'package:flutter_test/flutter_test.dart';
import 'package:vidtube_mobile/api/vidtube_api.dart';
import 'package:vidtube_mobile/main.dart';

class _FakeApi extends VidTubeApi {
  @override
  Future<List<VideoItem>> fetchHomeFeed({String? category}) async => const [
        VideoItem(
          id: 'vid-1',
          title: 'Big Buck Bunny — Adaptive HLS Open Movie',
          category: 'entertainment',
          durationSeconds: 634,
          viewCount: 142850,
          channelId: 'ch-1',
          channelName: 'Blender Open Movies',
          channelHandle: 'blender_open_movies',
        ),
      ];

  @override
  Future<List<VideoItem>> fetchTrending({String? category}) async => const [];
}

void main() {
  testWidgets('VidTube mobile renders YouTube feed, duration badge, and EN/Tamil toggle', (tester) async {
    await tester.pumpWidget(VidTubeApp(api: _FakeApi()));
    await tester.pumpAndSettle();

    expect(find.text('VidTube'), findsOneWidget);
    expect(find.text('Big Buck Bunny — Adaptive HLS Open Movie'), findsOneWidget);
    expect(find.text('10:34'), findsOneWidget);

    await tester.tap(find.text('தமிழ்'));
    await tester.pumpAndSettle();
    expect(find.text('முகப்பு'), findsOneWidget);
  });
}
