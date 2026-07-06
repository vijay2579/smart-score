import { uploadLecturerAnswerImage } from "../lecturer/uploadAnswerImage";

class LecturerAnswerImageUploadAdapter {
  constructor(loader, userId, onError) {
    this.loader = loader;
    this.userId = userId;
    this.onError = onError;
  }

  upload() {
    return this.loader.file
      .then((file) => uploadLecturerAnswerImage(file, this.userId))
      .then((url) => ({ default: url }))
      .catch((error) => {
        this.onError?.(error?.message || "Couldn't upload image.");
        return Promise.reject(error);
      });
  }

  abort() {}
}

export function createLecturerImageUploadAdapterPlugin(userId, onError) {
  return function LecturerImageUploadAdapterPlugin(editor) {
    editor.plugins.get("FileRepository").createUploadAdapter = (loader) =>
      new LecturerAnswerImageUploadAdapter(loader, userId, onError);
  };
}
