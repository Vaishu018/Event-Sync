export interface PosterTemplate {
  id: string;
  name: string;
  /** Absolute filesystem path to the stored image, e.g. under uploads/poster-templates/. */
  imagePath: string;
  isDefault: boolean;
  createdAt: string;
}

export interface NewPosterTemplateInput {
  name: string;
  imagePath: string;
}
