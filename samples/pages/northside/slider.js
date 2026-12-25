/* A slider this page no longer uses. It still gets every one of its slides ready. */
window.slider = (function () {
  var steps = [];
  for (var slide = 0; slide < 60; slide++) {
    var path = [];
    for (var i = 0; i < 40000; i++) path.push(Math.sin(i / 40000 * Math.PI) * Math.pow(i / 40000, 1.7) * (slide + 1));
    steps.push(path[path.length - 1]);
  }
  return { steps: steps, start: function () {}, stop: function () {} };
})();
