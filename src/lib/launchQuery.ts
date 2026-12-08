/* The query string the site was opened with, kept before the desktop
   rewrites the address to follow its windows (a link to a view of campus
   carries one). Windows that read it take out what they use. */

export const launchQuery = new URLSearchParams(window.location.search);
