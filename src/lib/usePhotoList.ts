import { useEffect, useState } from "react";

import { photoLoader, type PhotoListSets } from "./photos";

let cachedPhotoList: PhotoListSets | null = null;

/**
 * Loads `/photos/list.json` once and shares the resolved sets across views
 * so inscription lists can show thumbnails and filter without loading shards.
 */
export function usePhotoList(): PhotoListSets | null {
  const [list, setList] = useState<PhotoListSets | null>(cachedPhotoList);

  useEffect(() => {
    let active = true;
    void photoLoader.loadList().then((loaded) => {
      cachedPhotoList = loaded;
      if (active) setList(loaded);
    });
    return () => {
      active = false;
    };
  }, []);

  return list;
}
