class Review {
  const Review(this.id, this.rating, this.text);
  final String id;
  final int rating;
  final String? text;

  factory Review.fromJson(Map<String, dynamic> json) => Review(
    json['id'] as String,
    json['rating'] as int,
    json['reviewText'] as String?,
  );
}

class ReviewPage {
  const ReviewPage(
    this.average,
    this.ratingCount,
    this.reviewCount,
    this.items,
  );
  final double? average;
  final int ratingCount;
  final int reviewCount;
  final List<Review> items;

  factory ReviewPage.fromJson(Map<String, dynamic> json) => ReviewPage(
    (json['averageRating'] as num?)?.toDouble(),
    json['ratingCount'] as int,
    json['reviewCount'] as int,
    (json['items'] as List)
        .cast<Map<String, dynamic>>()
        .map(Review.fromJson)
        .toList(),
  );
}
