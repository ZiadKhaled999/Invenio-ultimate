import { GoogleGenAI } from '@google/genai';
import { MediaItem, MediaDetails, StreamInfo } from '../shared/types.js';

export class GeminiAIProvider {
  public readonly name = 'gemini_ai';
  private ai: GoogleGenAI | null = null;

  constructor() {
    const apiKey = process.env.GEMINI_API_KEY;
    if (apiKey && apiKey !== 'MY_GEMINI_API_KEY') {
      try {
        this.ai = new GoogleGenAI({ apiKey });
      } catch (e) {
        console.warn('Failed to initialize GoogleGenAI:', e);
      }
    }
  }

  async recommendOrSearch(userPrompt: string): Promise<MediaItem[]> {
    if (!this.ai) {
      return this.getFallbackRecommendations(userPrompt);
    }

    try {
      const response = await this.ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: `You are CineBox AI Movie Engine. The user is searching or asking for recommendations with prompt: "${userPrompt}".
Generate a JSON array of 6 realistic media items (movies or TV series) matching their query.
Return strictly JSON matching this structure without Markdown formatting or prose:
[
  {
    "id": "ai-rec-1",
    "title": "Movie or Series Title",
    "year": 2023,
    "type": "movie",
    "genre": ["Sci-Fi", "Action"],
    "rating": 8.5,
    "overview": "Short compelling overview of the movie."
  }
]`,
      });

      const text = response.text || '';
      const cleanJson = text.replace(/```json/g, '').replace(/```/g, '').trim();
      const parsed = JSON.parse(cleanJson);

      if (Array.isArray(parsed)) {
        return parsed.map((item: any, index: number) => ({
          id: item.id || `ai-gen-${index}-${Date.now()}`,
          title: item.title,
          year: item.year || 2024,
          type: item.type === 'series' ? 'series' : 'movie',
          provider: 'gemini_ai',
          rating: item.rating || 8.5,
          genre: item.genre || ['Recommended'],
          overview: item.overview,
          poster: item.poster || `https://images.unsplash.com/photo-1536440136628-849c177e76a1?w=600&auto=format&fit=crop&q=80`,
          banner: item.banner || `https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=1200&auto=format&fit=crop&q=80`
        }));
      }
    } catch (err) {
      console.warn('Gemini recommendation error, falling back to default:', err);
    }

    return this.getFallbackRecommendations(userPrompt);
  }

  private getFallbackRecommendations(prompt: string): MediaItem[] {
    return [
      {
        id: 'ai-rec-1',
        title: 'Ex Machina',
        poster: 'https://images.unsplash.com/photo-1536440136628-849c177e76a1?w=600&auto=format&fit=crop&q=80',
        banner: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=1200&auto=format&fit=crop&q=80',
        year: 2014,
        type: 'movie',
        provider: 'gemini_ai',
        rating: 7.7,
        genre: ['Sci-Fi', 'Drama', 'Mystery'],
        overview: 'A young programmer is selected to participate in a ground-breaking experiment in synthetic intelligence by evaluating the human qualities of a highly advanced humanoid A.I.'
      },
      {
        id: 'ai-rec-2',
        title: 'Severance',
        poster: 'https://images.unsplash.com/photo-1509198397868-475647b2a1e5?w=600&auto=format&fit=crop&q=80',
        banner: 'https://images.unsplash.com/photo-1440404653325-ab127d49abc1?w=1200&auto=format&fit=crop&q=80',
        year: 2022,
        type: 'series',
        provider: 'gemini_ai',
        rating: 8.7,
        genre: ['Sci-Fi', 'Thriller', 'Mystery'],
        overview: 'Mark leads a team of office workers whose memories have been surgically divided between their work and personal lives. When a mysterious colleague appears outside of work, it begins a journey to discover the truth about their jobs.',
        seasonsCount: 2,
        episodesCount: 19
      },
      {
        id: 'ai-rec-3',
        title: 'Arrival',
        poster: 'https://images.unsplash.com/photo-1451187580459-43490279c0fa?w=600&auto=format&fit=crop&q=80',
        banner: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=1200&auto=format&fit=crop&q=80',
        year: 2016,
        type: 'movie',
        provider: 'gemini_ai',
        rating: 7.9,
        genre: ['Sci-Fi', 'Drama', 'Mystery'],
        overview: 'A linguist works with the military to communicate with alien lifeforms after twelve mysterious spacecraft appear around the world.'
      }
    ];
  }

  async getStream(id: string): Promise<StreamInfo> {
    const demoHlsUrl = 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8';
    return {
      title: 'CineBox AI Stream Engine',
      url: demoHlsUrl,
      format: 'hls',
      provider: this.name,
      qualities: [
        { label: 'Auto Adaptive HLS', url: demoHlsUrl, format: 'hls' },
        { label: '1080p Standard', url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/TearsOfSteel.mp4', format: 'mp4' }
      ]
    };
  }
}
