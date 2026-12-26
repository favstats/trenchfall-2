#!/bin/zsh
# syntax check of every game module
cd "$(dirname $0)/../../trenchfall2" && for f in *.js */*.js; do node --check $f || exit 1; done && echo syntax ok
