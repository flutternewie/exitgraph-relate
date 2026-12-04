const video = document.getElementById('player');
let requestedStart = null;
function playSelection() {
  if (requestedStart === null) return;
  video.currentTime = requestedStart;
  requestedStart = null;
  video.play().catch(() => video.focus());
}
video.addEventListener('loadedmetadata', playSelection);
document.querySelectorAll('button[data-start]').forEach((button) => {
  button.addEventListener('click', () => {
    requestedStart = Number(button.dataset.start);
    if (video.readyState >= HTMLMediaElement.HAVE_METADATA) playSelection();
    else if (video.networkState === HTMLMediaElement.NETWORK_EMPTY) video.load();
  });
});
