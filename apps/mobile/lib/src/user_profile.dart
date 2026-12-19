import 'package:flutter/foundation.dart';

// Canonical IDs accepted by the User Service's update-profile DTO.
const genreLabels = {
  'fantasy': 'Fantasy',
  'science-fiction': 'Science fiction',
  'mystery': 'Mystery',
  'thriller': 'Thriller',
  'romance': 'Romance',
  'self-help': 'Self-help',
  'history': 'History',
  'technology': 'Technology',
  'fiction': 'Fiction',
  'non-fiction': 'Non-fiction',
  'biography': 'Biography',
  'horror': 'Horror',
};

class UserProfile {
  const UserProfile({
    this.displayName,
    this.bio,
    this.avatarUrl,
    this.preferredGenres = const [],
  });
  final String? displayName;
  final String? bio;
  final String? avatarUrl;
  final List<String> preferredGenres;

  factory UserProfile.fromJson(Map<String, dynamic> data) => UserProfile(
    displayName: data['displayName'] as String?,
    bio: data['bio'] as String?,
    avatarUrl: data['avatarUrl'] as String?,
    preferredGenres: (data['preferredGenres'] as List).cast<String>(),
  );

  Map<String, Object?> changesFrom(UserProfile original) => {
    if (displayName != original.displayName) 'displayName': displayName,
    if (bio != original.bio) 'bio': bio,
    if (avatarUrl != original.avatarUrl) 'avatarUrl': avatarUrl,
    if (!listEquals(preferredGenres, original.preferredGenres))
      'preferredGenres': preferredGenres,
  };
}
