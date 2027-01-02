export interface ComponentReviewSummary {
  componentId: string;
  averageRating: number;
  reviewCount: number;
}

export interface ReviewSummaryPort {
  getSummaries(componentIds?: string[]): Promise<Record<string, ComponentReviewSummary>>;
}
