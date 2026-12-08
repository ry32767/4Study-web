(() => {
  if (location.protocol === "file:")
    document.getElementById("home").hidden = true;
  for (const game of arcadeGames) {
    const link = document.createElement("a");
    link.className = "game-cover banner";
    if (game.theme) link.classList.add(game.theme);
    link.href = game.href;
    const copy = document.createElement("div");
    copy.className = "banner-copy";
    const caption = document.createElement("p");
    caption.className = "hero-kicker";
    caption.textContent = game.caption;
    const name = document.createElement("h2");
    name.className = "cover-name";
    name.textContent = game.title;
    const description = document.createElement("p");
    description.className = "cover-description";
    description.textContent = game.description;
    const play = document.createElement("span");
    play.className = "primary-btn";
    play.innerHTML = "ゲームを始める " + arcadeIcon("next");
    const image = document.createElement("img");
    image.className = "globe";
    image.src = game.image;
    image.alt = "";
    image.width = 780;
    image.height = 421;
    copy.append(caption, name, description, play);
    link.append(copy, image);
    document.getElementById("games").append(link);
  }
})();
