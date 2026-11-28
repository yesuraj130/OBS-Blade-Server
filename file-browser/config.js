/**
 * OBS Host File Browser - Default Configuration
 *
 * Edit these values directly without modifying server.js.
 * Environment variables (PORT, FILE_SERVER_PASSWORD, DELETE_PASSWORD,
 * MAX_UPLOAD_MB) take priority over these values if explicitly set.
 * For ffmpeg: checks config.js ffmpegPath first, then ./ffmpeg.exe (or ./ffmpeg),
 * then FFMPEG_PATH environment variable, then system PATH.
 * This file is loaded server-side only and is never served over HTTP.
 */
export default {
  port: 3000,
  password: '',
  deletePassword: '', // Password required when unlocking Delete Mode (even if empty, user must submit empty password)
  ffmpegPath: '', // Optional path to ffmpeg binary (e.g. 'C:\\ffmpeg\\bin\\ffmpeg.exe' or '/usr/bin/ffmpeg')
  maxUploadMb: 2048,
  defaultDir: '', // Folder to open on startup (empty = System Drives / Root, or '__DRIVES__', '__PROJECT__', or a folder path)
  defaultBookmarks: [
    // { name: 'OBS Media', path: 'C:\\OBS\\Media' },
  ],
};
