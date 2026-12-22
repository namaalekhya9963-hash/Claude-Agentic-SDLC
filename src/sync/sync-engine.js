export function syncDocument(sourceContent, existingContent = "") {
  if (!sourceContent || !sourceContent.trim()) {
    throw new Error("Source content cannot be empty");
  }

  if (sourceContent === existingContent) {
    return { updated: false, content: existingContent };
  }

  return { updated: true, content: sourceContent };
}
