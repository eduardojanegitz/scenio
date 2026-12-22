// Os relógios de um worker não são desacelerados quando a aba fica escondida.
setInterval(() => postMessage(0), 50);
