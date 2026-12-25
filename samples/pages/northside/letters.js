/* Makes the words in the price table as large as the table allows, one small step after the other. */
(function () {
  var table = document.querySelector('.prices table');
  var seen = false;
  window.addEventListener('scroll', function () {
    var box = table.getBoundingClientRect();
    var here = box.top < window.innerHeight * 0.6 && box.bottom > 0;
    if (here === seen) return;
    seen = here;
    if (!here) return;
    var cells = table.querySelectorAll('td');
    for (var i = 0; i < cells.length; i++) {
      var height = table.offsetHeight;
      for (var size = 8; size < 40; size += 0.07) {
        cells[i].style.fontSize = size + 'px';
        if (table.offsetHeight > height) break;
      }
      cells[i].style.fontSize = '';
    }
  });
})();
