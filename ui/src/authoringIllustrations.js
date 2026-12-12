import screens from './manualScreens.json' with { type: 'json' };
import { getLocale } from './i18n.js';
import { authoringMessage as message } from './authoringMessages.js';

// Callouts follow measured control bounds in each localized Chromium capture.
// Leave a gutter above and below the screenshot so arrows never cover labels.
export function illustrate(document, topic, heading) {
  const shot = screens[getLocale()][topic];
  if (!shot) return;
  const { width, height, marks, labels, src } = shot;
  const figure = document.createElement('figure'), button = document.createElement('button');
  const view = document.createElement('div'), caption = document.createElement('figcaption');
  button.type = 'button';
  button.className = 'manualImage';
  button.setAttribute('aria-label', message('manualZoom'));
  button.title = message('manualZoom');
  const picture = document.createElement('img');
  picture.alt = heading.textContent;
  picture.src = src;
  picture.width = width;
  picture.height = height;
  view.style.maxWidth = width + 'px';
  view.append(picture);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
  svg.setAttribute('aria-hidden', 'true');
  function shape(tag, attributes) {
    const node = document.createElementNS(svg.namespaceURI, tag);
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
    svg.append(node);
    return node;
  }
  marks.forEach(([x,y,w,h], i) => {
    const color = ['#60deff','#ffcd70'][i];
    const cx = x + w/2, cy = i ? height+16 : -16, end = i ? y+h+5 : y-5;
    const sign = i ? -1 : 1;
    shape('rect', { x:x-2, y:y-2, width:w+4, height:h+4, rx:5, stroke:color, 'stroke-width':2, fill:'none' });
    shape('path', { d:'M'+cx+' '+cy+' V'+end, stroke:color, 'stroke-width':2.5 });
    shape('path', { d:'M'+cx+' '+end+' l-6 '+(-9*sign)+' h12 Z', fill:color });
    shape('circle', { cx,cy,r:13,fill:color });
    shape('text', { x:cx, y:cy+5, 'text-anchor':'middle', fill:'#091321', 'font-size':15, 'font-weight':700 }).textContent = i+1;
    const label = document.createElement('span');
    label.textContent = message(labels[i]);
    caption.append(label);
  });
  view.append(svg);
  button.append(view);
  button.onclick = () => {
    const zoom = document.getElementById('manualZoom');
    const large = view.cloneNode(true);
    large.style.maxWidth = 'none';
    large.style.width = width * 1.6 + 'px';
    document.getElementById('zoomContent').replaceChildren(large, caption.cloneNode(true));
    zoom.showModal();
  };
  figure.append(button, caption);
  heading.after(figure);
}
