import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { InscriptionPhoto } from "../../lib/photos";
import { InscriptionPhotoSection } from "../InscriptionPhotos";

const PHOTO: InscriptionPhoto = {
  file: "u-1-1.webp",
  remote_url: null,
  width: 1200,
  height: 800,
  kind: "photo",
  caption: null,
  creator: "A. Photographer",
  institution: null,
  licence: "CC BY 4.0",
  licence_url: "https://creativecommons.org/licenses/by/4.0/",
  source_name: "Wikimedia Commons",
  source_url: "https://commons.wikimedia.org/wiki/File:U_1.jpg",
  changes: "cropped and resized",
  also_shows: ["U 2"],
};

describe("InscriptionPhotoSection", () => {
  it("shows the photo with its credit, licence, changes and source", () => {
    const html = renderToStaticMarkup(
      <InscriptionPhotoSection
        signum="U 1"
        entry={{ signum: "U 1", photos: [PHOTO], link: null }}
      />,
    );
    expect(html).toContain('src="/photos/u-1-1.webp"');
    expect(html).toContain('alt="Photo of U 1"');
    expect(html).toContain("Photo: A. Photographer");
    expect(html).toContain('href="https://creativecommons.org/licenses/by/4.0/"');
    expect(html).toContain("cropped and resized");
    expect(html).toContain("The picture also shows U 2.");
    expect(html).toContain('href="https://commons.wikimedia.org/wiki/File:U_1.jpg"');
  });

  it("links a picture on Wikimedia to its file page", () => {
    const url = "https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/U_1.jpg/960px-U_1.jpg";
    const html = renderToStaticMarkup(
      <InscriptionPhotoSection
        signum="U 1"
        entry={{ signum: "U 1", photos: [{ ...PHOTO, file: null, remote_url: url }], link: null }}
      />,
    );
    expect(html).toContain(`src="${url}"`);
    expect(html).not.toContain(`href="${url}"`);
  });

  it("links out when there is no openly licensed photo", () => {
    const html = renderToStaticMarkup(
      <InscriptionPhotoSection
        signum="SG-1"
        entry={{
          signum: "SG-1",
          photos: [],
          link: { label: "RuneS", url: "https://www.runesdb.de/en/find/1" },
        }}
      />,
    );
    expect(html).toContain("no openly licensed photo");
    expect(html).toContain('href="https://www.runesdb.de/en/find/1"');
    expect(html).not.toContain("<img");
  });

  it("renders nothing without photos or a safe link", () => {
    expect(renderToStaticMarkup(<InscriptionPhotoSection signum="U 3" entry={null} />)).toBe("");
    const unsafe = { label: "x", url: "javascript:alert(1)" };
    expect(
      renderToStaticMarkup(
        <InscriptionPhotoSection
          signum="U 3"
          entry={{ signum: "U 3", photos: [], link: unsafe }}
        />,
      ),
    ).toBe("");
  });
});
