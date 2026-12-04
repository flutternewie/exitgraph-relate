const video = document.getElementById('player');
const smallScreen = window.matchMedia('(max-width: 550px)');
const captions = video.querySelector('track');

function placeCaptions() {
  const atTop = smallScreen.matches && !document.fullscreenElement && !video.webkitDisplayingFullscreen;
  for (const cue of Array.from(captions.track.cues || [])) {
    cue.snapToLines = !atTop;
    cue.line = atTop ? 1 : 'auto';
  }
}
captions.addEventListener('load', placeCaptions);
smallScreen.addEventListener('change', placeCaptions);
document.addEventListener('fullscreenchange', placeCaptions);
video.addEventListener('webkitbeginfullscreen', placeCaptions);
video.addEventListener('webkitendfullscreen', placeCaptions);
video.textTracks.addEventListener('change', placeCaptions);
placeCaptions();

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
    const bounds = video.getBoundingClientRect();
    if (bounds.bottom <= 0 || bounds.top >= window.innerHeight) {
      video.focus({preventScroll:true});
      video.scrollIntoView({block:'center'});
    }
    requestedStart = Number(button.dataset.start);
    if (video.error || video.networkState === HTMLMediaElement.NETWORK_NO_SOURCE) {
      video.load();
    } else if (video.readyState >= HTMLMediaElement.HAVE_METADATA) {
      playSelection();
    } else if (video.networkState === HTMLMediaElement.NETWORK_EMPTY) {
      video.load();
    }
  });
});
